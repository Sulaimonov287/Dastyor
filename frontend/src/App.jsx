// Все страницы сайта
import { Navigate, Route, Routes } from "react-router-dom";
import AppShell from "./components/AppShell";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import PayMock from "./pages/PayMock";
import Register from "./pages/Register";
import Chats from "./pages/app/Chats";
import Complaints from "./pages/app/Complaints";
import Helpers from "./pages/app/Helpers";
import Home from "./pages/app/Home";
import NewTask from "./pages/app/NewTask";
import Notifications from "./pages/app/Notifications";
import Profile from "./pages/app/Profile";
import Relatives from "./pages/app/Relatives";
import Wallet from "./pages/app/Wallet";
import AdminComplaints from "./pages/admin/Complaints";
import Overview from "./pages/admin/Overview";
import AdminPayments from "./pages/admin/Payments";
import Payouts from "./pages/admin/Payouts";
import AdminTasks from "./pages/admin/Tasks";
import Users from "./pages/admin/Users";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/pay/mock/:id" element={<PayMock />} />

      <Route path="/app" element={<AppShell area="app" />}>
        <Route index element={<Home />} />
        <Route path="new" element={<NewTask />} />
        <Route path="helpers" element={<Helpers />} />
        <Route path="relatives" element={<Relatives />} />
        <Route path="wallet" element={<Wallet />} />
        <Route path="chats" element={<Chats />} />
        <Route path="chats/:id" element={<Chats />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="profile" element={<Profile />} />
        <Route path="complaints" element={<Complaints />} />
      </Route>

      <Route path="/admin" element={<AppShell area="admin" />}>
        <Route index element={<Overview />} />
        <Route path="users" element={<Users />} />
        <Route path="tasks" element={<AdminTasks />} />
        <Route path="complaints" element={<AdminComplaints />} />
        <Route path="payments" element={<AdminPayments />} />
        <Route path="payouts" element={<Payouts />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
