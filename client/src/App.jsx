import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppProvider } from "./components/AppContext.jsx";
import Home from "./components/Home.jsx";
import KidHome, { SectionActivities } from "./components/KidHome.jsx";
import ActivityPlayer from "./components/ActivityPlayer.jsx";
import AdminPanel from "./components/AdminPanel.jsx";

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/kid" element={<KidHome />} />
          <Route path="/kid/section/:sectionId" element={<SectionActivities />} />
          <Route path="/kid/activity/:activityId" element={<ActivityPlayer />} />
          <Route path="/admin" element={<AdminPanel />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
}
