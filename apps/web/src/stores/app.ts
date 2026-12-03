import { defineStore } from 'pinia';

export interface Toast {
  id: number;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

let toastId = 0;

export const useAppStore = defineStore('app', {
  state: () => ({
    sidebarCollapsed: false,
    mobileSidebarOpen: false,
    selectedBranchId: sessionStorage.getItem('stockpilot:branch') ?? '',
    toasts: [] as Toast[],
  }),
  actions: {
    toggleSidebar() {
      this.sidebarCollapsed = !this.sidebarCollapsed;
    },
    setBranch(branchId: string) {
      this.selectedBranchId = branchId;
      if (branchId) sessionStorage.setItem('stockpilot:branch', branchId);
      else sessionStorage.removeItem('stockpilot:branch');
    },
    notify(type: Toast['type'], title: string, message?: string) {
      const toast: Toast = { id: ++toastId, type, title, message };
      this.toasts.push(toast);
      setTimeout(() => this.dismiss(toast.id), 5000);
    },
    success(title: string, message?: string) {
      this.notify('success', title, message);
    },
    error(title: string, message?: string) {
      this.notify('error', title, message);
    },
    dismiss(id: number) {
      this.toasts = this.toasts.filter((toast) => toast.id !== id);
    },
    branchParam(): Record<string, string> {
      return this.selectedBranchId ? { branchId: this.selectedBranchId } : {};
    },
  },
});
