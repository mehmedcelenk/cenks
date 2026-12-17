import { X, ChevronRight, FileText, LogIn, PanelsTopLeft, Columns2, Type, Flame, BookOpen, House, Pencil, Printer, QrCode, SlidersHorizontal, Users } from 'lucide';
import { icon } from '../../shared/icon.ts';

const navigationIcons = {
  X, ChevronRight, FileText, LogIn, PanelsTopLeft, Columns2, Type, Flame,
  home: House,
  room: Users,
  settings: SlidersHorizontal,
  courses: BookOpen,
  pen: Pencil,
  print: Printer,
  qr: QrCode,
};

export function renderNavigationIcons(): void {
  for (const [name, nodes] of Object.entries(navigationIcons)) {
    document.querySelectorAll(`[data-nav-icon="${name}"]`).forEach(slot => {
      slot.innerHTML = icon(nodes, 20);
    });
  }
}
