import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { supabase } from './supabaseMobile'

// Register this device for push: ask permission, fetch the Expo token, store it in push_tokens
// (works signed-out for the daily digest; ties to the profile when signed in so followed-team
// kickoff alerts can find the right devices). Safe to call repeatedly — token is the PK.
export async function registerForPush(): Promise<boolean> {
  try {
    if (!Device.isDevice) return false
    const { status: existing } = await Notifications.getPermissionsAsync()
    let status = existing
    if (existing !== 'granted') {
      const req = await Notifications.requestPermissionsAsync()
      status = req.status
    }
    if (status !== 'granted') return false

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'PitchOdds',
        importance: Notifications.AndroidImportance.DEFAULT,
      })
    }
    const token = (await Notifications.getExpoPushTokenAsync()).data
    const {
      data: { user },
    } = await supabase.auth.getUser()
    // Insert first (anon policy allows it); if the token exists, tie it to the current user.
    const { error } = await supabase
      .from('push_tokens')
      .insert({ token, profile_id: user?.id ?? null, platform: Platform.OS })
    if (error) {
      await supabase.from('push_tokens').update({ profile_id: user?.id ?? null }).eq('token', token)
    }
    return true
  } catch {
    return false
  }
}

export async function toggleFollow(teamId: number): Promise<'followed' | 'unfollowed' | 'auth'> {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return 'auth'
  const { data: existing } = await supabase
    .from('team_follows')
    .select('team_id')
    .eq('team_id', teamId)
    .maybeSingle()
  if (existing) {
    await supabase.from('team_follows').delete().eq('team_id', teamId)
    return 'unfollowed'
  }
  await supabase.from('team_follows').insert({ profile_id: user.id, team_id: teamId })
  registerForPush() // fire-and-forget: following implies wanting the alerts
  return 'followed'
}

export async function followedTeams(): Promise<Set<number>> {
  const { data } = await supabase.from('team_follows').select('team_id')
  return new Set((data ?? []).map((r) => r.team_id))
}
