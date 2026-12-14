import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { useTeacherAuth } from './auth-context';
import AccountsPage from './accounts/AccountsPage';
import ControlPanelPage from './ControlPanelPage';
import LoginPage from './LoginPage';
import SessionsPage from './SessionsPage';
import { TeacherAuthProvider } from './TeacherAuthProvider';

function TeacherHome() {
  const { auth } = useTeacherAuth();
  return auth ? <SessionsPage /> : <LoginPage />;
}

function RequireTeacher({ children }: { children: ReactNode }) {
  const { auth } = useTeacherAuth();
  return auth ? children : <Navigate to="/teacher" replace />;
}

/** Everything under `/teacher`: sign in → your games → the control panel of one game. */
export default function TeacherRoutes() {
  return (
    <TeacherAuthProvider>
      <Routes>
        <Route index element={<TeacherHome />} />
        <Route
          path="sessions/:sessionId"
          element={
            <RequireTeacher>
              <ControlPanelPage />
            </RequireTeacher>
          }
        />
        <Route
          path="accounts"
          element={
            <RequireTeacher>
              <AccountsPage />
            </RequireTeacher>
          }
        />
        <Route path="*" element={<Navigate to="/teacher" replace />} />
      </Routes>
    </TeacherAuthProvider>
  );
}
