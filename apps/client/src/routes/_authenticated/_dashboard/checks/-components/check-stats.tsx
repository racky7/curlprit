import { useSuspenseQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'

import { Card } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatDuration, formatUptime } from '@/lib/check-format'
import { checkStatsQueryOptions, STATS_PERIODS, type StatsPeriod } from '@/queries/check-stats'

const barTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** How a check did over a period: its uptime and response times, and when runs failed. */
export default function CheckStats({ checkId, period }: { checkId: string; period: StatsPeriod }) {
  const { data } = useSuspenseQuery(checkStatsQueryOptions(checkId, period))
  const { bars, responseTimes } = data
  const { p50, p95, p99 } = responseTimes
  const currentPeriod = STATS_PERIODS.find(({ value }) => value === period)
  const passed = bars.reduce((sum, bar) => sum + bar.passed, 0)
  const failed = bars.reduce((sum, bar) => sum + bar.failed, 0)
  const total = passed + failed
  const summary =
    total === 0
      ? 'No results in this period'
      : `${failed.toLocaleString('en')} of ${total.toLocaleString('en')} runs failed`

  const kpis = [
    {
      label: 'Uptime',
      value: total === 0 ? null : formatUptime(passed, failed),
      note: summary,
    },
    {
      label: 'p50 response time',
      value: p50 === null ? null : formatDuration(p50),
      note: 'Half of passed runs took this or less',
    },
    {
      label: 'p95 response time',
      value: p95 === null ? null : formatDuration(p95),
      note: '95% of passed runs took this or less',
    },
    {
      label: 'p99 response time',
      value: p99 === null ? null : formatDuration(p99),
      note: '99% of passed runs took this or less',
    },
  ]

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <h2>{currentPeriod?.title}</h2>
        <Tabs value={period}>
          <TabsList aria-label="Period">
            {STATS_PERIODS.map(({ value }) => (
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
                {value}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {kpis.map(({ label, value, note }) => (
          <Card key={label} className="gap-1 p-4">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-2xl font-semibold">{value ?? '–'}</dd>
            <dd className="text-muted-foreground text-xs">{note}</dd>
          </Card>
        ))}
      </dl>
      <Card className="gap-4 p-6">
        <h3>Uptime history</h3>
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
          <span>{currentPeriod?.startLabel}</span>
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
    </section>
  )
}
