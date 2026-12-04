import { Navigate, type RouteObject } from "react-router";
import App from "./App";
import CategoryPage from "./pages/CategoryPage";
import Home from "./pages/Home";
import PhonePage from "./pages/PhonePage";
import PlaylistPage from "./pages/PlaylistPage";
import Settings from "./pages/Settings";
import StatsPage from "./pages/StatsPage";
import YearPage from "./pages/YearPage";

// 모든 화면은 여기에만 적는다. main.tsx 가 이 배열로 라우터를 만들고 window.__baze.routes 로 미리보기에 알린다.
// App(src/App.tsx)은 왼쪽 서랍장·아래 플레이어를 두르고, 지금 화면은 <Outlet /> 에 그린다.
export const routes: RouteObject[] = [
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <Home /> },
      { path: "c/:id", element: <CategoryPage /> },
      { path: "p/:id", element: <PlaylistPage /> },
      { path: "stats", element: <StatsPage /> },
      { path: "stats/year", element: <YearPage /> },
      { path: "phone", element: <PhonePage /> },
      { path: "settings", element: <Settings /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
];
