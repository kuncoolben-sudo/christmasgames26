import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { Spinner } from './components/Spinner';
import LandingPage from './features/landing/LandingPage';
import NotFoundPage from './features/landing/NotFoundPage';

// One chunk per role: the scanner phone never downloads three.js, the projector never downloads the QR generator.
const TeacherRoutes = lazy(() => import('./features/teacher/TeacherRoutes'));
const DisplayPage = lazy(() => import('./features/display/DisplayPage'));
const ScannerPage = lazy(() => import('./features/scanner/ScannerPage'));
const LabPage = lazy(() => import('./features/lab/LabPage'));
const SoundCheckPage = lazy(() => import('./features/sounds/SoundCheckPage'));
const StoryPreviewPage = lazy(() => import('./features/story/StoryPreviewPage'));
const VideoTestPage = lazy(() => import('./features/story/video-test/VideoTestPage'));

export function App() {
  return (
    <AppErrorBoundary>
      <BrowserRouter>
        <Suspense fallback={<Spinner className="min-h-dvh" />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/teacher/*" element={<TeacherRoutes />} />
            <Route path="/display" element={<DisplayPage />} />
            <Route path="/scanner" element={<ScannerPage />} />
            <Route path="/lab" element={<LabPage homeHref="/" />} />
            <Route path="/sounds" element={<SoundCheckPage />} />
            <Route path="/story" element={<StoryPreviewPage />} />
            <Route path="/story-test" element={<VideoTestPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AppErrorBoundary>
  );
}
