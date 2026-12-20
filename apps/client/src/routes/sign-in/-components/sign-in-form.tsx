import { useMutation } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import type { FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { signInWithEmail } from '@/lib/auth-client'
import { clearSessionQueries } from '@/queries/session'

function textField(form: FormData, name: string): string {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}

type SignInFormProps = {
  /** An in-app path to go to once signed in. */
  redirectTo: string
}

export default function SignInForm({ redirectTo }: SignInFormProps) {
  const router = useRouter()
  const signInMutation = useMutation({
    mutationFn: signInWithEmail,
    onSuccess: async () => {
      clearSessionQueries()
      await router.navigate({ href: redirectTo, replace: true })
    },
  })

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    signInMutation.mutate({
      email: textField(form, 'email'),
      password: textField(form, 'password'),
    })
  }

  return (
    <form className="grid gap-4" onSubmit={onSubmit}>
      <div className="grid gap-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      {signInMutation.error && (
        <p role="alert" className="text-destructive text-sm">
          {signInMutation.error.message}
        </p>
      )}
      <Button type="submit" disabled={signInMutation.isPending}>
        {signInMutation.isPending ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  )
}
