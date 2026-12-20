import { createFileRoute } from '@tanstack/react-router'

import { PageHeader } from '@/components/app-shell'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

export const Route = createFileRoute('/_authenticated/profile/')({
  staticData: { crumb: 'Profile' },
  component: ProfilePage,
})

function ProfilePage() {
  const { user } = Route.useRouteContext().session

  const fields = [
    { label: 'Name', value: user.name || '—' },
    { label: 'Email', value: user.email },
    { label: 'Role', value: 'Owner' },
    { label: 'Member since', value: dateFormat.format(new Date(user.createdAt)) },
  ]

  return (
    <>
      <PageHeader title="Profile" description="Your account details." />
      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-[max-content_1fr] gap-x-8 gap-y-3">
            {fields.map((field) => (
              <div key={field.label} className="contents">
                <dt className="text-muted-foreground">{field.label}</dt>
                <dd>{field.value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </>
  )
}
