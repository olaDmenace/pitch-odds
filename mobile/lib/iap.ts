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

export type ProOffer = { price: string; buy: () => Promise<'ok' | 'cancelled' | 'error'> }

// The current monthly Pro package with its store-localized price string.
export async function getProOffer(): Promise<ProOffer | null> {
  if (!iapAvailable() || !Purchases) return null
  try {
    const offerings = await Purchases.getOfferings()
    const pkg = offerings.current?.monthly ?? offerings.current?.availablePackages?.[0]
    if (!pkg) return null
    const P = Purchases
    return {
      price: pkg.product.priceString,
      buy: async () => {
        try {
          await P.purchasePackage(pkg)
          return 'ok'
        } catch (e) {
          const err = e as { userCancelled?: boolean }
          return err?.userCancelled ? 'cancelled' : 'error'
        }
      },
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
