import LinkDeviceClient from './link-device-client'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Connect the mobile app · 3 Boxes Jobs',
  description: 'Sign in once here and get a code to connect the 3 Boxes Jobs mobile app.',
}

export default function LinkDevicePage() {
  const googleClientId = process.env.GOOGLE_CLIENT_ID ?? process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? ''
  return <LinkDeviceClient googleClientId={googleClientId} />
}
