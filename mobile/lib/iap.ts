import { Platform } from 'react-native'
import Constants from 'expo-constants'

// In-app purchase via RevenueCat: Apple StoreKit on iOS (required by App Review 3.1.1 — a
// Pro account may only access its membership in the app if membership is ALSO purchasable in
// the app) and Google Play Billing on Android. One code path; the store key decides.
//
// A platform sells only when its public RevenueCat SDK key is set in app.json `extra`
// (`rcIosKey`, `rcAndroidKey`). With no key the platform sells nothing and every screen
// shows the neutral membership line — that is how Android ran until Play Billing was set up.
//
// OTA-SAFETY: binaries built before this shipped don't contain the native module, and OTA
// updates reach them too. Everything degrades to "not available" (the Account tab then
// shows the neutral membership line) instead of crashing on a missing native module.
let Purchases: typeof import('react-native-purchases').default | null = null
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let ProductCategory: any = null
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const RN = require('react-native-purchases')
  Purchases = RN.default
  ProductCategory = RN.PRODUCT_CATEGORY ?? null
} catch {
  Purchases = null
}

const RC_KEY: string =
  (Platform.OS === 'ios'
    ? Constants.expoConfig?.extra?.rcIosKey
    : Platform.OS === 'android'
      ? Constants.expoConfig?.extra?.rcAndroidKey
      : '') ?? ''

let configured = false

export function iapAvailable(): boolean {
  return Purchases != null && RC_KEY.length > 0
}

// Who the purchase is charged to and managed by, for the wording App Review and Play both
// require on the purchase screen.
export const STORE_ACCOUNT = Platform.OS === 'android' ? 'Google Play account' : 'Apple ID'
export const STORE_MANAGE =
  Platform.OS === 'android' ? 'Google Play, under Payments & subscriptions' : 'your Apple ID Settings'

// Google Play names a subscription `<subscription id>:<base plan id>` (e.g.
// `pro_monthly:monthly`); Apple and one-time products use the bare id.
function isProduct(identifier: string, id: string): boolean {
  return identifier === id || identifier.startsWith(`${id}:`)
}

// Identify purchases by the Supabase profile id so the RevenueCat webhook can grant the
// subscription to the right account server-side. Call after sign-in state is known.
export async function configureIap(profileId: string | null): Promise<void> {
  if (!iapAvailable() || !Purchases) return
  try {
    if (!configured) {
      Purchases.configure({ apiKey: RC_KEY })
      configured = true
    }
    if (profileId) await Purchases.logIn(profileId)
  } catch {
    /* IAP is best-effort at configure time; purchase attempts surface their own errors */
  }
}

export type BuyResult = 'ok' | 'cancelled' | 'error'
export type ProOffer = { price: string; buy: () => Promise<BuyResult> }
export type ProOffers = {
  monthly: ProOffer | null // auto-renewable
  weekend: ProOffer | null // non-renewing, 3 days — server sets the expiry
  season: ProOffer | null // non-renewing, 10 months — server sets the expiry
}

function toOffer(P: NonNullable<typeof Purchases>, pkg: { product: { priceString: string } }): ProOffer {
  return {
    price: pkg.product.priceString,
    buy: async () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await P.purchasePackage(pkg as any)
        return 'ok'
      } catch (e) {
        const err = e as { userCancelled?: boolean }
        return err?.userCancelled ? 'cancelled' : 'error'
      }
    },
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function storeProductToOffer(P: NonNullable<typeof Purchases>, product: any): ProOffer {
  return {
    price: product.priceString,
    buy: async () => {
      try {
        await P.purchaseStoreProduct(product)
        return 'ok'
      } catch (e) {
        const err = e as { userCancelled?: boolean }
        return err?.userCancelled ? 'cancelled' : 'error'
      }
    },
  }
}

// All three ways in, mirroring the web: monthly membership plus the two passes. Two paths:
// the RevenueCat offering when it's configured, else the store DIRECTLY by product id —
// the offering dashboard being empty must never blank the purchase screen again
// (2026-08-17/21: empty `default` offering hid every buy button and cost a rejection).
export async function getProOffers(): Promise<ProOffers | null> {
  if (!iapAvailable() || !Purchases) return null
  const P = Purchases
  try {
    const offerings = await P.getOfferings()
    const all = offerings.current?.availablePackages ?? []
    const byProduct = (id: string) => all.find((p) => isProduct(p.product.identifier, id)) ?? null
    const monthlyPkg = offerings.current?.monthly ?? byProduct('pro_monthly')
    const weekendPkg = byProduct('weekend_pass_1') ?? byProduct('pro_weekend')
    const seasonPkg = byProduct('season_pass_1') ?? byProduct('pro_season')
    if (monthlyPkg || weekendPkg || seasonPkg) {
      return {
        monthly: monthlyPkg ? toOffer(P, monthlyPkg) : null,
        weekend: weekendPkg ? toOffer(P, weekendPkg) : null,
        season: seasonPkg ? toOffer(P, seasonPkg) : null,
      }
    }
  } catch {
    /* fall through to the direct store path */
  }
  try {
    const subs = await P.getProducts(
      ['pro_monthly'],
      ProductCategory?.SUBSCRIPTION ?? undefined
    )
    const passes = await P.getProducts(
      ['weekend_pass_1', 'season_pass_1'],
      ProductCategory?.NON_SUBSCRIPTION ?? undefined
    )
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const find = (list: any[], id: string) => list.find((p) => isProduct(p.identifier, id)) ?? null
    const monthly = find(subs, 'pro_monthly')
    const weekend = find(passes, 'weekend_pass_1')
    const season = find(passes, 'season_pass_1')
    if (!monthly && !weekend && !season) return null
    return {
      monthly: monthly ? storeProductToOffer(P, monthly) : null,
      weekend: weekend ? storeProductToOffer(P, weekend) : null,
      season: season ? storeProductToOffer(P, season) : null,
    }
  } catch {
    return null
  }
}

export async function restorePurchases(): Promise<boolean> {
  if (!iapAvailable() || !Purchases) return false
  try {
    const info = await Purchases.restorePurchases()
    return Object.keys(info.entitlements.active).length > 0
  } catch {
    return false
  }
}

// The store receipt on THIS device, independent of any PitchOdds account.
//
// App Review 5.1.1(v) (2026-09-03): membership must be purchasable without registering, so
// entitlement can no longer be read from the profile row alone — an anonymous buyer has no
// profile. RevenueCat holds the receipt against an anonymous app_user_id; when the buyer
// later signs in, `configureIap(profileId)` aliases that id to their account and the webhook
// grants server-side, at which point the DB agrees and this becomes belt-and-braces.
//
// Returns false (never throws) when the native module is absent, the store is unreachable or
// this platform has no store key — Pro then falls back to the server's answer alone.
export async function localProActive(): Promise<boolean> {
  if (!iapAvailable() || !Purchases) return false
  try {
    await configureIap(null) // no-op when already configured; never clobbers a logged-in id
    const info = await Purchases.getCustomerInfo()
    return Object.keys(info.entitlements.active).length > 0
  } catch {
    return false
  }
}
