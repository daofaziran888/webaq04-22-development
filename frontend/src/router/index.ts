import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'
import CrossModulePanel from '@/views/CrossModulePanel.vue'
import ReportWorkbench from '@/views/ReportWorkbench.vue'
import ArchiveWorkbench from '@/views/ArchiveWorkbench.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/cross-module', name: 'cross-module', component: CrossModulePanel },
    { path: '/report', name: 'report', component: ReportWorkbench },
    { path: '/archive', name: 'archive', component: ArchiveWorkbench },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
