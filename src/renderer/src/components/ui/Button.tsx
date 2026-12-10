import { LoaderCircle, type LucideIcon } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'
import { cx } from '../../lib/format'

type Variant = 'default' | 'primary' | 'attention' | 'ghost'

/**
 * `icon` leads the label. While `pending` (see `useAction`), a spinner takes
 * its place and the button is disabled unless `disabled` says otherwise.
 */
export function Button({
  variant = 'default',
  size = 'md',
  icon: Icon,
  pending = false,
  disabled,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: 'sm' | 'md'
  icon?: LucideIcon
  pending?: boolean
}) {
  return (
    <button
      type="button"
      {...props}
      disabled={disabled ?? pending}
      aria-busy={pending || undefined}
      className={cx(
        // No pointer-events-none when disabled: a click must not fall through
        // to a parent link, and a disabled button's title still shows.
        'inline-flex items-center justify-center gap-1.5 rounded-md border transition-colors disabled:opacity-40 whitespace-nowrap',
        size === 'sm' ? 'h-7 px-2.5 text-[12px]' : 'h-8 px-3 text-[13px]',
        variant === 'primary' &&
          'bg-white text-black border-white font-medium enabled:hover:bg-white/90',
        variant === 'default' &&
          'border-line-strong text-zinc-200 enabled:hover:border-white/30 enabled:hover:text-white',
        variant === 'attention' &&
          'border-amber-300/30 text-amber-200 enabled:hover:border-amber-300/60',
        variant === 'ghost' &&
          'border-transparent text-zinc-400 enabled:hover:text-white enabled:hover:bg-white/[.06]',
        className
      )}
    >
      {pending ? (
        <LoaderCircle className="w-3.5 h-3.5 shrink-0 spin" />
      ) : (
        Icon && <Icon className="w-3.5 h-3.5 shrink-0" />
      )}
      {children}
    </button>
  )
}

export function IconButton({
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'inline-flex items-center justify-center w-7 h-7 rounded-md text-zinc-400 enabled:hover:text-white enabled:hover:bg-white/10 transition-colors disabled:opacity-40',
        className
      )}
    />
  )
}
