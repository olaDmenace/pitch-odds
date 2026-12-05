// Adds the Android Firebase config (needed for push) on top of app.json.
//
// google-services.json is not committed (the repo is public). EAS builds get it from the
// GOOGLE_SERVICES_JSON file variable; a local copy at mobile/google-services.json works too.
// With neither present the app still builds, just without Android push.
const fs = require('fs')
const path = require('path')

module.exports = ({ config }) => {
  const local = path.join(__dirname, 'google-services.json')
  const file = process.env.GOOGLE_SERVICES_JSON || (fs.existsSync(local) ? './google-services.json' : null)
  if (!file) return config
  return { ...config, android: { ...config.android, googleServicesFile: file } }
}
