import { HELP } from '../sim/help'
import { Modal } from '../components/ui'

/** 命令速查表：和终端里的 help、讲义的速查页是同一份数据。点一条命令就填进终端。 */
export function HelpModal({ open, onOpenChange, onCommand }: { open: boolean; onOpenChange: (open: boolean) => void; onCommand: (command: string) => void }) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Git 命令速查表" description="终端里输入 help 也能看到它。点一条命令，它会填进终端的输入框。" wide>
      <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        {HELP.map((group) => (
          <section key={group.title}>
            <h3 className="mb-1 text-sm font-semibold text-accent">{group.title}</h3>
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => (
                <li key={item.cmd}>
                  <button
                    type="button"
                    onClick={() => {
                      onCommand(item.cmd.replace(/<[^>]+>/g, '').trimEnd())
                      onOpenChange(false)
                    }}
                    className="flex w-full cursor-pointer flex-col items-start rounded-md px-2 py-1 text-left transition-colors duration-150 hover:bg-overlay active:scale-[0.99]"
                  >
                    <code className="font-mono text-xs text-info">{item.cmd}</code>
                    <span className="text-xs leading-5 text-muted">{item.zh}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  )
}
