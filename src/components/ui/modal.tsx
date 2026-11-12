import { X } from "lucide-react"
import type { ReactNode } from "react"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  maxWidth?: string
}

const maxWidthClass = (maxWidth: string) => {
  switch (maxWidth) {
    case "max-w-sm":
      return "max-w-sm sm:max-w-sm"
    case "max-w-md":
      return "max-w-md sm:max-w-md"
    case "max-w-lg":
      return "max-w-lg sm:max-w-lg"
    case "max-w-xl":
      return "max-w-xl sm:max-w-xl"
    default:
      return cn(maxWidth, "sm:max-w-md")
  }
}

export default function Modal({
  isOpen,
  onClose,
  title,
  children,
  footer,
  maxWidth = "max-w-md",
}: ModalProps) {
  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        showCloseButton={false}
        className={cn("gap-0 overflow-hidden p-0", maxWidthClass(maxWidth))}
      >
        <DialogHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border px-6 py-4 text-left">
          <DialogTitle className="font-semibold text-foreground">{title}</DialogTitle>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground transition-colors hover:text-foreground"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </DialogHeader>

        <div className="p-6">{children}</div>

        {footer ? (
          <DialogFooter className="border-t border-border bg-muted px-6 py-4 sm:justify-stretch">
            <div className="w-full">{footer}</div>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
