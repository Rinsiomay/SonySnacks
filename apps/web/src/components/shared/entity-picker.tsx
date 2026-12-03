import { Package, Users } from "lucide-react";
import type { ReactNode } from "react";
import { SelectField, type SelectFieldProps } from "./field";

export interface PickerOption {
  value: string;
  label: string;
}

type EntityPickerProps = Omit<SelectFieldProps, "label" | "children" | "leading" | "multiple"> & {
  label?: ReactNode;
  options: readonly PickerOption[];
  placeholder?: string;
};

function EntityPicker({
  label,
  options,
  placeholder,
  leading,
  required = true,
  ...props
}: EntityPickerProps & { leading: ReactNode }) {
  return (
    <SelectField {...props} label={label} required={required} leading={leading}>
      <option value="" disabled={required}>{placeholder}</option>
      {options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
    </SelectField>
  );
}

export function ProductPicker({ label = "Produk", placeholder = "Pilih produk", ...props }: EntityPickerProps) {
  return <EntityPicker {...props} label={label} placeholder={placeholder} leading={<Package size={16} />} />;
}

export function PartnerPicker({ label = "Mitra", placeholder = "Pilih mitra", ...props }: EntityPickerProps) {
  return <EntityPicker {...props} label={label} placeholder={placeholder} leading={<Users size={16} />} />;
}
