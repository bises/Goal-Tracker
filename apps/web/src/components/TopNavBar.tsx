import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth0 } from '@auth0/auth0-react';
import {
  CalendarDays,
  ChevronDown,
  CircleCheckBig,
  FolderClosed,
  House,
  Lightbulb,
  LogOut,
  Plus,
  Target,
} from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';

const sections = [
  { path: '/', label: 'Home', Icon: House },
  { path: '/planner', label: 'Planner', Icon: CalendarDays },
  { path: '/tasks', label: 'Tasks', Icon: CircleCheckBig },
  { path: '/goals', label: 'Goals', Icon: Target },
  { path: '/projects', label: 'Projects', Icon: FolderClosed },
  { path: '/ideas', label: 'Ideas', Icon: Lightbulb },
];

export const TopNavBar = ({ onAddClick }: { onAddClick: () => void }) => {
  const { user, logout } = useAuth0();
  const initials = user?.name
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((name) => name[0])
    .join('')
    .toUpperCase();
  return (
    <header className="app-header">
      <div className="app-bar">
        <Link to="/" className="brand">
          <img src="/icon.svg" width="36" height="36" alt="" />
          Goal Tracker
        </Link>
        <nav aria-label="Main" className="app-nav">
          {sections.map(({ path, label, Icon }) => (
            <NavLink key={path} to={path}>
              <Icon size={18} aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="account">
          <button className="primary-btn" onClick={onAddClick}>
            <Plus size={18} />
            Add task
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Account menu"
              className="flex items-center min-h-11 gap-1.5 rounded-full"
            >
              <Avatar className="size-9">
                <AvatarImage src={user?.picture} alt="" referrerPolicy="no-referrer" />
                <AvatarFallback className="bg-avatar text-avatar-foreground font-bold text-sm">
                  {initials || '?'}
                </AvatarFallback>
              </Avatar>
              <ChevronDown size={15} className="hidden sm:block" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel>
                <p className="truncate">{user?.name || 'User'}</p>
                <p className="text-xs text-muted-foreground font-normal truncate">{user?.email}</p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => logout({ logoutParams: { returnTo: window.location.origin } })}
              >
                <LogOut size={16} />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
};
