import { onRequestPost as __api_ai_chat_ts_onRequestPost } from "/home/mehmedbaykan/codes/ortaklar/functions/api/ai-chat.ts"
import { onRequestPost as __api_org_teacher_login_ts_onRequestPost } from "/home/mehmedbaykan/codes/ortaklar/functions/api/org-teacher-login.ts"
import { onRequestGet as __api_org_videos_ts_onRequestGet } from "/home/mehmedbaykan/codes/ortaklar/functions/api/org-videos.ts"
import { onRequestPost as __api_push_broadcast_ts_onRequestPost } from "/home/mehmedbaykan/codes/ortaklar/functions/api/push-broadcast.ts"
import { onRequestPost as __api_push_notify_ts_onRequestPost } from "/home/mehmedbaykan/codes/ortaklar/functions/api/push-notify.ts"
import { onRequestPost as __api_qr_login_ts_onRequestPost } from "/home/mehmedbaykan/codes/ortaklar/functions/api/qr-login.ts"
import { onRequestPost as __api_ui_events_ts_onRequestPost } from "/home/mehmedbaykan/codes/ortaklar/functions/api/ui-events.ts"

export const routes = [
    {
      routePath: "/api/ai-chat",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_ai_chat_ts_onRequestPost],
    },
  {
      routePath: "/api/org-teacher-login",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_org_teacher_login_ts_onRequestPost],
    },
  {
      routePath: "/api/org-videos",
      mountPath: "/api",
      method: "GET",
      middlewares: [],
      modules: [__api_org_videos_ts_onRequestGet],
    },
  {
      routePath: "/api/push-broadcast",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_push_broadcast_ts_onRequestPost],
    },
  {
      routePath: "/api/push-notify",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_push_notify_ts_onRequestPost],
    },
  {
      routePath: "/api/qr-login",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_qr_login_ts_onRequestPost],
    },
  {
      routePath: "/api/ui-events",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_ui_events_ts_onRequestPost],
    },
  ]