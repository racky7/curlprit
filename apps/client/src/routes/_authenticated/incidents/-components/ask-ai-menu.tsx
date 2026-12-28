import { ChevronDown, Copy } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { toast } from '@/components/ui/toast'

import { ClaudeIcon, CursorIcon } from './ai-icons'

/** These links open the desktop app with the prompt filled in. The user still has to send it. */
const TOOLS = [
  {
    name: 'Cursor',
    Icon: CursorIcon,
    link: 'cursor://anysphere.cursor-deeplink/prompt?text=',
  },
  { name: 'Claude', Icon: ClaudeIcon, link: 'claude://code/new?q=' },
]
/** Cursor's limit for a whole link. Claude allows more. */
const MAX_LINK_LENGTH = 10_000

/** Hands a prompt to the user's own AI, which can also see their code. */
export default function AskAiMenu({ prompt }: { prompt: string }) {
  const encodedPrompt = encodeURIComponent(prompt)

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt)
      toast.add({ type: 'success', title: 'Prompt copied', description: 'Paste it into any AI' })
    } catch {
      toast.add({ type: 'error', title: "Couldn't copy the prompt" })
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="gap-2" />}>
        <span className="flex gap-1">
          <CursorIcon />
          <ClaudeIcon />
        </span>
        Ask your AI
        <ChevronDown className="text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {TOOLS.map(({ name, Icon, link }) => (
          <DropdownMenuItem
            key={name}
            disabled={link.length + encodedPrompt.length > MAX_LINK_LENGTH}
            render={<a href={link + encodedPrompt} />}
            // A page can't tell whether the app opened.
            onClick={() =>
              toast.add({
                type: 'info',
                title: `Opening ${name}`,
                description: 'Nothing happened? Copy the prompt instead.',
              })
            }
          >
            <Icon />
            Open in {name}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={copyPrompt}>
          <Copy aria-hidden />
          Copy prompt
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
