import { Card } from '@/components/ui/card'
import { describeAssertion, formatInterval } from '@/lib/check-format'
import type { Check } from '@/queries/checks'

import { FormSection } from './form-section'

const BODY_LABELS = { json: 'JSON', raw: 'Raw' }

/** The check's saved setup, read-only, in the same order as the form. */
export default function CheckDetails({ check }: { check: Check }) {
  const { method, url, headers, body } = check.config

  return (
    <Card className="gap-0 divide-y py-0 *:p-6">
      <FormSection title="Request">
        <dl className="flex flex-col gap-4">
          <Detail label="Method">
            <span className="font-mono">{method}</span>
          </Detail>
          <Detail label="URL">
            <span className="font-mono wrap-anywhere">{url}</span>
          </Detail>
          <Detail label="Headers">
            {headers.length === 0
              ? 'None'
              : headers.map(({ name, value }, index) => (
                  // Names can repeat, and this list never changes order.
                  <div key={index} className="font-mono wrap-anywhere">
                    {name}: {value}
                  </div>
                ))}
          </Detail>
          <Detail label={body ? `Body (${BODY_LABELS[body.type]})` : 'Body'}>
            {body ? (
              <pre className="bg-background max-h-72 overflow-auto rounded-md border p-3 wrap-anywhere whitespace-pre-wrap">
                {body.content}
              </pre>
            ) : (
              'None'
            )}
          </Detail>
        </dl>
      </FormSection>

      <FormSection title="Assertions">
        {check.assertions.length === 0 ? (
          <p>Any 2xx status passes.</p>
        ) : (
          <ul className="flex flex-col gap-1 font-mono">
            {check.assertions.map((assertion, index) => (
              <li key={index}>{describeAssertion(assertion)}</li>
            ))}
          </ul>
        )}
      </FormSection>

      <FormSection title="Schedule">
        <dl className="flex flex-col gap-4">
          <Detail label="Frequency">{formatInterval(check.intervalSeconds)}</Detail>
          <Detail label="Response timeout threshold">{check.timeoutMs} ms</Detail>
        </dl>
      </FormSection>
    </Card>
  )
}

function Detail({ label, children }: React.PropsWithChildren<{ label: string }>) {
  return (
    <div className="grid gap-1 sm:grid-cols-[12rem_minmax(0,1fr)]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{children}</dd>
    </div>
  )
}
