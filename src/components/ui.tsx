import { AlertDialog, Dialog, Select, Switch } from '@base-ui/react'
import { IconCheck, IconChevronDown, IconX } from '@tabler/icons-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '../lib/cn'

type Variant = 'default' | 'primary' | 'danger' | 'ghost'

const VARIANT: Record<Variant, string> = {
  default: 'border border-line bg-panel text-ink hover:bg-overlay hover:border-line-strong',
  primary: 'border border-accent bg-accent text-canvas font-semibold hover:bg-accent-hover hover:border-accent-hover',
  danger: 'border border-deleted/60 bg-transparent text-deleted hover:bg-deleted-wash',
  ghost: 'border border-transparent bg-transparent text-muted hover:bg-overlay hover:text-ink',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  small?: boolean
}

/** 操作台里的按钮：按下时轻微下沉，给一点手感。 */
export function Button({ variant = 'default', small, className, type = 'button', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors duration-150 select-none',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        'disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.98] disabled:active:scale-100',
        small ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-sm',
        VARIANT[variant],
        className,
      )}
      {...props}
    />
  )
}

interface ModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  children?: ReactNode
  footer?: ReactNode
  /** 破坏性操作用 AlertDialog：焦点被锁在弹窗里，Esc 等同取消 */
  danger?: boolean
  wide?: boolean
}

/** 居中弹窗。带 danger 时按警告对话框处理，用于重置、删除这类收不回来的操作。 */
export function Modal({ open, onOpenChange, title, description, children, footer, danger, wide }: ModalProps) {
  const Parts = danger ? AlertDialog : Dialog
  return (
    <Parts.Root open={open} onOpenChange={onOpenChange}>
      <Parts.Portal>
        <Parts.Backdrop className="backdrop fixed inset-0 z-20 bg-black/60" />
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center p-4">
          <Parts.Popup
            className={cn(
              'popup pointer-events-auto flex max-h-[85dvh] w-full flex-col gap-4 rounded-xl border border-line bg-panel p-6 shadow-2xl',
              wide ? 'max-w-3xl' : 'max-w-lg',
            )}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <Parts.Title className="text-balance text-lg font-semibold text-ink">{title}</Parts.Title>
                {description ? <Parts.Description className="text-pretty mt-1 text-sm leading-relaxed text-muted">{description}</Parts.Description> : null}
              </div>
              <Parts.Close
                aria-label="关闭"
                className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-overlay hover:text-ink"
              >
                <IconX className="size-4" />
              </Parts.Close>
            </div>
            {children ? <div className="min-h-0 overflow-y-auto">{children}</div> : null}
            {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">{footer}</div> : null}
          </Parts.Popup>
        </div>
      </Parts.Portal>
    </Parts.Root>
  )
}

export interface Choice<T extends string> {
  value: T
  label: string
  hint?: string
}

interface SelectFieldProps<T extends string> {
  value: T
  onChange: (value: T) => void
  items: Choice<T>[]
  label: string
  className?: string
  disabled?: boolean
}

/** 下拉选择：Base UI 的 Select，键盘和读屏都由它负责。 */
export function SelectField<T extends string>({ value, onChange, items, label, className, disabled }: SelectFieldProps<T>) {
  return (
    <Select.Root value={value} onValueChange={(next) => onChange(next as T)} disabled={disabled}>
      <Select.Trigger
        aria-label={label}
        className={cn(
          'flex h-8 min-w-0 cursor-pointer items-center justify-between gap-2 rounded-md border border-line bg-panel px-3 text-sm text-ink',
          'hover:bg-overlay hover:border-line-strong data-[popup-open]:border-accent disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
      >
        <Select.Value>{(current: T) => items.find((i) => i.value === current)?.label ?? current}</Select.Value>
        <Select.Icon className="text-muted">
          <IconChevronDown className="size-4" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner sideOffset={4} className="z-30 outline-none">
          <Select.Popup className="popup max-h-72 min-w-(--anchor-width) overflow-y-auto rounded-md border border-line bg-panel p-1">
            <Select.List>
              {items.map((item) => (
                <Select.Item
                  key={item.value}
                  value={item.value}
                  className="flex cursor-pointer items-start gap-2 rounded-sm px-2 py-1.5 text-sm text-ink outline-none data-[highlighted]:bg-overlay"
                >
                  <Select.ItemIndicator className="mt-0.5 w-4 text-accent">
                    <IconCheck className="size-4" />
                  </Select.ItemIndicator>
                  <Select.ItemText>
                    <span className="block">{item.label}</span>
                    {item.hint ? <span className="block text-xs text-muted">{item.hint}</span> : null}
                  </Select.ItemText>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  )
}

interface ToggleProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
}

export function Toggle({ checked, onChange, label }: ToggleProps) {
  return (
    <Switch.Root
      checked={checked}
      onCheckedChange={onChange}
      className="relative flex h-5 w-9 cursor-pointer items-center rounded-full border border-line-strong bg-overlay p-0.5 data-[checked]:border-accent data-[checked]:bg-accent"
    >
      <Switch.Thumb className="size-3.5 rounded-full bg-ink transition-transform duration-150 ease-out data-[checked]:translate-x-4" />
      <span className="sr-only">{label}</span>
    </Switch.Root>
  )
}
