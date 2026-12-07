import { Route, Routes, useLocation } from "react-router-dom";
import { AppShell, RequireAdmin } from "./components/AppShell";
import { SiteFooter } from "./components/SiteFooter";
import Landing from "./pages/Landing";
import Pricing from "./pages/Pricing";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import VerifyEmail from "./pages/VerifyEmail";
import Dashboard from "./pages/Dashboard";
import NewEdit from "./pages/NewEdit";
import EditSettings from "./pages/EditSettings";
import Jobs from "./pages/Jobs";
import JobDetail from "./pages/JobDetail";
import Payments from "./pages/Payments";
import Profile from "./pages/Profile";
import AdminOverview from "./pages/admin/AdminOverview";
import AdminPayments from "./pages/admin/AdminPayments";
import AdminUsers from "./pages/admin/AdminUsers";
import AdminJobs from "./pages/admin/AdminJobs";
import AdminSettings from "./pages/admin/AdminSettings";
import NotFound from "./pages/NotFound";

export default function App() {
  const { pathname } = useLocation();
  // Authenticated shells render the footer inside their own layout.
  const shellPage = pathname.startsWith("/app") || pathname.startsWith("/admin");

  return (
    <div className="flex min-h-screen flex-col">
      <div className="flex-1">
        <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/pricing" element={<Pricing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/verify-email" element={<VerifyEmail />} />

      <Route path="/app" element={<AppShell />}>
        <Route index element={<Dashboard />} />
        <Route path="new" element={<NewEdit />} />
        <Route path="edit/:videoId" element={<EditSettings />} />
        <Route path="jobs" element={<Jobs />} />
        <Route path="jobs/:id" element={<JobDetail />} />
        <Route path="payments" element={<Payments />} />
        <Route path="profile" element={<Profile />} />
      </Route>

      <Route path="/admin" element={<AppShell />}>
        <Route index element={<RequireAdmin><AdminOverview /></RequireAdmin>} />
        <Route path="payments" element={<RequireAdmin><AdminPayments /></RequireAdmin>} />
        <Route path="users" element={<RequireAdmin><AdminUsers /></RequireAdmin>} />
        <Route path="jobs" element={<RequireAdmin><AdminJobs /></RequireAdmin>} />
        <Route path="settings" element={<RequireAdmin><AdminSettings /></RequireAdmin>} />
      </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </div>
      {shellPage ? null : <SiteFooter />}
    </div>
  );
}
