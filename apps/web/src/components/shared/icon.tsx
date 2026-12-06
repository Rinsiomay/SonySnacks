import {
  ArrowRight, CircleCheck, ExternalLink, Info, ListFilter, Mail, MapPin, Menu,
  Pencil, Plus, Printer, Search, X, type LucideProps,
} from "lucide-react";

const icons = {
  search: Search,
  "list-filter": ListFilter,
  plus: Plus,
  pencil: Pencil,
  "map-pin": MapPin,
  printer: Printer,
  menu: Menu,
  x: X,
  "arrow-right": ArrowRight,
  "circle-check": CircleCheck,
  info: Info,
  "external-link": ExternalLink,
  mail: Mail,
};

interface IconProps extends Omit<LucideProps, "aria-hidden" | "aria-label" | "name" | "role" | "size"> {
  name: keyof typeof icons;
  size?: 16 | 20 | 24 | 32;
  label?: string;
}

export function Icon({ name, size = 24, label, ...props }: IconProps) {
  const Glyph = icons[name];
  return (
    <Glyph {...props} size={size} focusable="false"
      aria-hidden={label ? undefined : true} role={label ? "img" : undefined} aria-label={label} />
  );
}
