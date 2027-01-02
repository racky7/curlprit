import { useSuspenseQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'

import { Card } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatUptime } from '@/lib/check-format'
import { UPTIME_PERIODS, uptimeQueryOptions, type UptimePeriod } from '@/queries/uptime'

const barTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** The share of runs that passed over a period, and when the others failed. */
export default function UptimeCard({ checkId, period }: { checkId: string; period: UptimePeriod }) {
  const { data: bars } = useSuspenseQuery(uptimeQueryOptions(checkId, period))
  const passed = bars.reduce((sum, bar) => sum + bar.passed, 0)
  const failed = bars.reduce((sum, bar) => sum + bar.failed, 0)
  const total = passed + failed
  const summary =
    total === 0
      ? 'No results in this period'
      : `${failed.toLocaleString('en')} of ${total.toLocaleString('en')} runs failed`

  return (
    <Card className="gap-4 p-6">
      <div className="flex items-center justify-between gap-4">
        <h2>Uptime</h2>
        <Tabs value={period}>
          <TabsList aria-label="Uptime period">
            {UPTIME_PERIODS.map(({ value, label }) => (
              <TabsTrigger
                key={value}
                value={value}
                nativeButton={false}
                render={
                  <Link
                    to="/checks/$checkId"
                    params={{ checkId }}
                    search={{ period: value }}
                    resetScroll={false}
                  />
                }
              >
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3">
        {total > 0 && (
          <span className="text-3xl font-semibold">{formatUptime(passed, failed)}</span>
        )}
        <span className="text-muted-foreground">{summary}</span>
      </div>
      <div role="img" aria-label={`Uptime bars: ${summary}`} className="flex h-10 gap-0.5">
        {bars.map((bar) => {
          const barTotal = bar.passed + bar.failed
          return (
            <Tooltip key={bar.startsAt}>
              <TooltipTrigger render={<div className="flex flex-1 flex-col gap-0.5" />}>
                {barTotal === 0 && <div className="bg-off-bg flex-1 rounded-xs" />}
                {bar.passed > 0 && <div className="bg-ok flex-1 rounded-xs" />}
                {bar.failed > 0 && (
                  <div
                    className="bg-bad shrink-0 rounded-xs"
                    // At least 15%, so that a single failure is visible.
                    style={{ height: `${Math.max(15, (bar.failed / barTotal) * 100)}%` }}
                  />
                )}
              </TooltipTrigger>
              <TooltipContent className="flex-col items-start gap-0.5">
                <span>{barTime.formatRange(new Date(bar.startsAt), new Date(bar.endsAt))}</span>
                <span>
                  {barTotal === 0
                    ? 'No results'
                    : `${formatUptime(bar.passed, bar.failed)} · ${bar.failed} of ${barTotal} runs failed`}
                </span>
              </TooltipContent>
            </Tooltip>
          )
        })}
      </div>
      <div className="text-muted-foreground flex flex-wrap justify-between gap-x-4 gap-y-2 text-xs">
        <span>{UPTIME_PERIODS.find(({ value }) => value === period)?.startLabel}</span>
        {/* On a line of its own on small screens. */}
        <div className="order-last flex w-full gap-4 sm:order-none sm:w-auto">
          {[
            { label: 'Passed', color: 'bg-ok' },
            { label: 'Failed', color: 'bg-bad' },
            { label: 'No results', color: 'bg-off-bg' },
          ].map(({ label, color }) => (
            <span key={label} className="flex items-center gap-1.5">
              <span className={`${color} size-2 rounded-xs`} aria-hidden />
              {label}
            </span>
          ))}
        </div>
        <span>Now</span>
      </div>
    </Card>
  )
}
