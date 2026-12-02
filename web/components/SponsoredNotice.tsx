// The disclosure shown with every paid article. One component so the wording cannot drift
// between the index and the article page.
export default function SponsoredNotice({ sponsor }: { sponsor?: string }) {
  return (
    <p className="border border-bd px-4 py-3 text-[13px] leading-relaxed text-mut">
      <b className="text-ink">Sponsored.</b>{' '}
      {sponsor
        ? `This article was paid for by ${sponsor}.`
        : 'Articles in this section are paid for by the companies named on them.'}{' '}
      Sponsors have no say over PitchOdds predictions, slips or the public record, and a
      sponsored article is not a recommendation by PitchOdds. Not betting advice. 18+.
    </p>
  )
}
