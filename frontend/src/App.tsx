import { Navigate, Route, Routes } from 'react-router'
import { Layout } from './components/Layout'
import { HealthProvider } from './health/HealthProvider'
import AboutPage from './pages/AboutPage'
import CameraPage from './pages/CameraPage'
import DetectPage from './pages/DetectPage'
import HistoryPage from './pages/HistoryPage'

/** Router được bọc ở main.tsx (BrowserRouter) để test có thể dùng MemoryRouter */
export default function App() {
  return (
    <HealthProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<DetectPage />} />
          <Route path="camera" element={<CameraPage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HealthProvider>
  )
}
