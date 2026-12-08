import { Switch } from "@base-ui/react/switch";

/** A labelled boolean switch. The native button gives the visible track one tab stop. */
export function SwitchControl({ checked, describedBy, id, invalid, label, onChange }: {
    checked: boolean;
    describedBy?: string;
    id: string;
    invalid?: boolean;
    label: string;
    onChange: (checked: boolean) => void;
}) {
    return (
        <Switch.Root
            aria-describedby={describedBy}
            aria-invalid={invalid}
            aria-label={label}
            checked={checked}
            className="bg-muted-foreground data-checked:bg-primary focus-visible:ring-ring relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
            id={id}
            nativeButton
            onCheckedChange={onChange}
            render={<button type="button" />}
        >
            <Switch.Thumb className="bg-background ml-0.5 size-4 rounded-full shadow-sm transition-transform data-checked:translate-x-4 motion-reduce:transition-none" />
        </Switch.Root>
    );
}
