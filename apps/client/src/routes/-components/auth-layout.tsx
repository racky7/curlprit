import Logo from '@/components/logo'

import ProductPreview from './product-preview'

type AuthLayoutProps = {
  title: string
  description?: React.ReactNode
  children: React.ReactNode
}

/** The pages for people who aren't signed in: a form, next to a look at the product. */
export default function AuthLayout({ title, description, children }: AuthLayoutProps) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <main className="flex flex-col px-6 py-6 sm:px-8 sm:py-8">
        <Logo />
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-8 py-12">
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl">{title}</h1>
            {description && <p className="text-muted-foreground wrap-anywhere">{description}</p>}
          </div>
          {children}
        </div>
      </main>

      <aside className="bg-muted hidden flex-col justify-center border-l px-12 py-8 lg:flex">
        <div className="mx-auto flex w-full max-w-lg flex-col gap-8">
          <div className="flex flex-col gap-2">
            <h2 className="text-3xl tracking-tight">Know if your API is working</h2>
            <p className="text-foreground-2">
              Curlprit calls your endpoints on a schedule and records every result
            </p>
          </div>
          <ProductPreview />
        </div>
      </aside>
    </div>
  )
}
