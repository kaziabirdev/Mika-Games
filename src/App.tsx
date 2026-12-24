import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { About, CategoryPage, Contact, GamePage, Home, NotFound, Privacy, Terms } from './pages/Pages';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="category/:slug" element={<CategoryPage />} />
        <Route path="game/:slug" element={<GamePage />} />
        <Route path="about" element={<About />} />
        <Route path="contact" element={<Contact />} />
        <Route path="privacy" element={<Privacy />} />
        <Route path="terms" element={<Terms />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
