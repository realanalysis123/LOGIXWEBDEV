import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { AppIcon, type AppIconName } from "./icons";

export type Workspace =
  | "booking"
  | "modules"
  | "registrations"
  | "payments"
  | "calendar"
  | "referral"
  | "availability"
  | "attendance"
  | "reviews"
  | "tutor-profiles"
  | "account-profile";

export type AppShellUser = {
  nama: string;
  is_admin: boolean;
  is_tutor: boolean;
};

export type AppShellMenuItem = {
  id: Workspace;
  label: string;
  icon: AppIconName;
  visible: boolean;
};

type AppShellProps = {
  user: AppShellUser;
  workspace: Workspace;
  menuItems: AppShellMenuItem[];
  onNavigate: (workspace: Workspace) => void;
  onSignOut: () => void;
  children: ReactNode;
  footer?: ReactNode;
  title: string;
  description: string;
  logoReplay: number;
  logoXSpin: number;
  onReplayLogo: (event: MouseEvent<HTMLButtonElement>) => void;
  onOpenProfile?: () => void;
};

type BrandLogoProps = {
  className: string;
  logoReplay: number;
  logoXSpin: number;
  onReplayLogo: (event: MouseEvent<HTMLButtonElement>) => void;
  onOpenProfile?: () => void;
};

export function BrandLogo({
  className,
  logoReplay,
  logoXSpin,
  onReplayLogo,
}: BrandLogoProps) {
  return (
    <button
      className={className}
      type="button"
      aria-label="Replay the LOGIX integral x logo animation"
      onClick={onReplayLogo}
    >
      <svg
        key={logoReplay}
        className="brand-logo play"
        viewBox="170 440 1230 620"
        role="img"
        aria-labelledby="brand-logo-title"
      >
        <title id="brand-logo-title">LOGIX Education</title>
        <g className="logo-integral">
          <path d="M540 466C585 462 610 495 598 528C588 552 555 550 546 536C538 522 544 505 530 497C512 490 488 515 468 565C430 660 400 760 365 840C335 910 295 953 250 952C212 951 190 922 199 892C207 868 245 868 254 890C260 906 258 922 272 922C292 920 315 868 340 790C380 680 412 590 444 528C468 488 505 466 540 466Z" />
        </g>
        <g className="logo-radical">
          <path pathLength="1" d="M420 828L510 915L625 612L1285 608" />
        </g>
        <text className="logo-letters" x="620" y="870">ogı</text>
        <g
          key={logoXSpin}
          className={logoXSpin ? "logo-x spin" : "logo-x"}
          data-logo-x
        >
          <text x="1122" y="868">x</text>
        </g>
        <text className="logo-education" x="620" y="1032" textLength="435" lengthAdjust="spacing">education</text>
      </svg>
    </button>
  );
}

function getUserInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase() || "L";
}

export default function AppShell({
  user,
  workspace,
  menuItems,
  onNavigate,
  onSignOut,
  children,
  footer,
  title,
  description,
  logoReplay,
  logoXSpin,
  onReplayLogo,
  onOpenProfile,
}: AppShellProps) {
  const [isDrawerOpen, setIsDrawerOpen] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 767px)");
    const updateViewport = (event?: MediaQueryListEvent) => {
      const matches = event ? event.matches : mediaQuery.matches;
      setIsMobile(matches);
      if (matches) {
        setIsDrawerOpen(false);
      }
    };

    updateViewport();
    mediaQuery.addEventListener("change", updateViewport);
    return () => {
      mediaQuery.removeEventListener("change", updateViewport);
    };
  }, []);

  useEffect(() => {
    const sidebar = sidebarRef.current;
    if (!sidebar) return;

    if (!isDrawerOpen) {
      sidebar.setAttribute("inert", "");
    } else {
      sidebar.removeAttribute("inert");
    }
  }, [isDrawerOpen]);

  useEffect(() => {
    if (!isDrawerOpen || !isMobile) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sidebarRef.current
      ?.querySelector<HTMLElement>("[data-drawer-initial-focus]")
      ?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsDrawerOpen(false);
        return;
      }

      if (event.key !== "Tab" || !sidebarRef.current) return;
      const focusableElements = Array.from(
        sidebarRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);
      const first = focusableElements[0];
      const last = focusableElements[focusableElements.length - 1];
      if (!first || !last) return;

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      menuButtonRef.current?.focus();
    };
  }, [isDrawerOpen, isMobile]);

  const roles = [
    user.is_admin ? "Admin" : null,
    user.is_tutor ? "Tutor" : null,
  ].filter((role): role is string => role !== null);
  if (!roles.length) roles.push("Student");

  function navigateTo(workspaceId: Workspace) {
    onNavigate(workspaceId);
    if (window.matchMedia("(max-width: 767px)").matches) setIsDrawerOpen(false);
  }

  function toggleDrawer() {
    setIsMobile(window.matchMedia("(max-width: 767px)").matches);
    setIsDrawerOpen((open) => !open);
  }

  return (
    <div className={`app-shell${isDrawerOpen ? " sidebar-open" : " sidebar-collapsed"}`}>
      {isMobile && isDrawerOpen && (
        <button
          type="button"
          className="sidebar-overlay"
          aria-label="Close navigation"
          onClick={() => setIsDrawerOpen(false)}
        />
      )}

      <div
        className={`sidebar-slide-track${isDrawerOpen ? " is-open" : " is-collapsed"}`}
      >
        <aside
          id="app-sidebar"
          className={`app-sidebar${isDrawerOpen ? " is-open" : ""}`}
          aria-label="Dashboard sidebar"
          aria-hidden={!isDrawerOpen}
          ref={sidebarRef}
        >
          <div className="sidebar-brand">
            <BrandLogo
              className="sidebar-logo"
              logoReplay={logoReplay}
              logoXSpin={logoXSpin}
              onReplayLogo={onReplayLogo}
            />
            <span className="environment-label">
              {user.is_admin ? "ADMIN PORTAL" : user.is_tutor ? "TUTOR PORTAL" : "STUDENT PORTAL"}
            </span>
          </div>

          <nav className="sidebar-nav" aria-label="Learning space">
            {menuItems.filter((item) => item.visible).map((item, index) => (
              <button
                key={item.id}
                type="button"
                className={`sidebar-nav-item${workspace === item.id ? " active" : ""}`}
                aria-label={item.label}
                aria-current={workspace === item.id ? "page" : undefined}
                title={item.label}
                data-drawer-initial-focus={index === 0 ? true : undefined}
                onClick={() => navigateTo(item.id)}
              >
                <AppIcon name={item.icon} className="sidebar-nav-icon" />
                <span className="sidebar-nav-label">{item.label}</span>
              </button>
            ))}
          </nav>

          <div className="sidebar-bottom">
            <button
              type="button"
              className={`sidebar-profile sidebar-profile-button${workspace === "account-profile" ? " active" : ""}`}
              aria-label="Edit profile"
              aria-current={workspace === "account-profile" ? "page" : undefined}
              title="Click to edit profile"
              onClick={() => {
                if (onOpenProfile) {
                  onOpenProfile();
                } else {
                  navigateTo("account-profile");
                }
                if (window.matchMedia("(max-width: 767px)").matches) setIsDrawerOpen(false);
              }}
            >
              <span className="sidebar-avatar" aria-hidden="true">
                {getUserInitials(user.nama)}
              </span>
              <div className="sidebar-profile-copy">
                <strong title={user.nama}>{user.nama}</strong>
                <div className="sidebar-role-list">
                  {roles.map((role) => (
                    <span className="sidebar-role" key={role}>{role}</span>
                  ))}
                </div>
              </div>
            </button>
            <button
              className="sidebar-sign-out"
              type="button"
              onClick={onSignOut}
              title="Sign out"
            >
              <AppIcon name="signOut" className="sidebar-nav-icon" />
              <span className="sidebar-nav-label">Sign out</span>
            </button>
          </div>
        </aside>
      </div>

      <div className="app-main">
        <header className="dashboard-topbar">
          <button
            ref={menuButtonRef}
            className={`sidebar-toggle${isDrawerOpen ? " is-open" : ""}`}
            type="button"
            aria-label={isDrawerOpen ? "Sembunyikan menu samping" : "Tampilkan menu samping"}
            aria-expanded={isDrawerOpen}
            aria-controls="app-sidebar"
            title={isDrawerOpen ? "Sembunyikan menu samping (layar penuh)" : "Tampilkan menu samping"}
            onClick={toggleDrawer}
          >
            <AppIcon name="sidebar" />
          </button>
          <div className="dashboard-heading">
            <span className="eyebrow">YOUR LOGIX LEARNING SPACE</span>
            <h1 id="catalog-title">{title}</h1>
            <p className="panel-description">{description}</p>
          </div>
        </header>
        <div className="workspace-content" key={workspace}>
          {children}
        </div>
        {footer}
      </div>
    </div>
  );
}
