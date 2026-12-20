import { useMutation } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'

import { signOutSession } from '@/queries/session'

export function useSignOut() {
  const router = useRouter()

  return useMutation({
    mutationFn: signOutSession,
    onSuccess: () => {
      void router.navigate({ to: '/sign-in', replace: true })
    },
  })
}
