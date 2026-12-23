// lucide-react icons (the set the Olivine apps use), 16px unless a size is given.
import { ArrowDown, ArrowUp, ArrowUpDown, Camera, ChevronDown, Eye, EyeOff, LogOut, Mail, Phone, ShieldCheck, UserRound } from 'lucide-react';

// Drona mark, as drawn in the Dealer, Purchase, Production and Inventory apps.
export const DronaMark = ({ size = 22 }) => (
  <svg width={size} height={Math.round((size * 16) / 28)} viewBox="0 0 28 16" fill="none" aria-hidden="true">
    <path d="M7.5 2.5C4.5 2.5 2.5 5 2.5 8s2 5.5 5 5.5c4.5 0 8.5-11 13-11 3 0 5 2.5 5 5.5s-2 5.5-5 5.5c-4.5 0-8.5-11-13-11Z" stroke="#18244f" strokeWidth="2.6" strokeLinecap="round" />
  </svg>
);

const at16 = (Icon) => (props) => <Icon size={16} aria-hidden="true" {...props} />;

export const UserIcon = at16(UserRound);
export const LogoutIcon = at16(LogOut);
export const ChevronIcon = at16(ChevronDown);
export const CameraIcon = at16(Camera);
export const PhoneIcon = at16(Phone);
export const MailIcon = at16(Mail);
export const ShieldIcon = at16(ShieldCheck);
export const EyeIcon = at16(Eye);
export const EyeOffIcon = at16(EyeOff);
const SORT_ICONS = { asc: at16(ArrowUp), desc: at16(ArrowDown), '': at16(ArrowUpDown) };
export const SortIcon = ({ dir = '', ...props }) => { const Icon = SORT_ICONS[dir]; return <Icon {...props} />; };
