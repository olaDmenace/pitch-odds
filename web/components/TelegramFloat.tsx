// Floating "join us on Telegram" button, bottom-right on every page - lifted clear of the
// tab bar under 1024px.
export default function TelegramFloat() {
  return (
    <a
      href="https://telegram.me/pitchOddsPredictions"
      rel="noopener"
      aria-label="Join us on Telegram"
      title="Join us on Telegram"
      className="press fixed bottom-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+12px)] right-4 z-20 grid h-12 w-12 place-items-center rounded-full bg-inv text-on-inv shadow-overlay lg:bottom-6 lg:right-6"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M21.9 4.1c.3-1.2-.9-2.2-2-1.7L2.7 9.2c-1.2.5-1.1 2.2.1 2.6l4.7 1.5 1.8 5.6c.4 1.1 1.8 1.4 2.6.5l2.5-2.7 4.9 3.6c1 .7 2.4.2 2.7-1l3-15.2h-.1zM9.4 13.1l8.6-6.4c.3-.2.6.2.4.4l-6.7 6.9c-.2.2-.3.5-.4.8l-.4 2.6c0 .3-.5.3-.6 0l-1-3.3c-.1-.4 0-.8.4-1z" />
      </svg>
    </a>
  )
}
