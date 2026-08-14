import { Platform } from 'react-native'
import Constants from 'expo-constants'

// Apple In-App Purchase via RevenueCat — required by App Review 3.1.1 (a Pro account may
// only access its membership in the app if membership is ALSO purchasable in the app).
//
// OTA-SAFETY: binaries built before this shipped don't contain the native module, and OTA
// updates reach them too. Everything degrades to "not available" (the Account tab then
// shows the neutral membership line) instead of crashing on a missing native module.
let Purchases: typeof import('react-native-purchases').default | null = null
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Purchases = require('react-native-purchases').default
} catch {
  Purchases = null
}

const RC_IOS_KEY: string = Constants.expoConfig?.extra?.rcIosKey ?? ''

let configured = false

export function iapAvailable(): boolean {
  return Platform.OS === 'ios' && Purchases != null && RC_IOS_KEY.length > 0
}

// Identify purchases by the Supabase profile id so the RevenueCat webhook can grant the
// subscription to the right account server-side. Call after sign-in state is known.
export async function configureIap(profileId: string | null): Promise<void> {
  if (!iapAvailable() || !Purchases) return
  try {
    if (!configured) {
      Purchases.configure({ apiKey: RC_IOS_KEY })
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

// All three ways in, mirroring the web: monthly membership plus the two passes. Packages
// are matched by their App Store product id so RevenueCat package naming can't break us.
export async function getProOffers(): Promise<ProOffers | null> {
  if (!iapAvailable() || !Purchases) return null
  try {
    const P = Purchases
    const offerings = await P.getOfferings()
    const all = offerings.current?.availablePackages ?? []
    const byProduct = (id: string) => all.find((p) => p.product.identifier === id) ?? null
    const monthlyPkg = offerings.current?.monthly ?? byProduct('pro_monthly')
    const weekendPkg = byProduct('weekend_pass_1') ?? byProduct('pro_weekend')
    const seasonPkg = byProduct('season_pass_1') ?? byProduct('pro_season')
    if (!monthlyPkg && !weekendPkg && !seasonPkg) return null
    return {
      monthly: monthlyPkg ? toOffer(P, monthlyPkg) : null,
      weekend: weekendPkg ? toOffer(P, weekendPkg) : null,
      season: seasonPkg ? toOffer(P, seasonPkg) : null,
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
