import { useRoutes, Navigate } from "react-router";
import { useEffect } from "react";
import { Toaster } from "./hooks/useToast";
import SignIn from "./pages/AuthPages/SignIn";
import SignUp from "./pages/AuthPages/SignUp";
import NotFound from "./pages/OtherPage/NotFound";
import UserProfiles from "./pages/UserProfiles";
import Projects from "./pages/Projects";
import AppLayout from "./layout/AppLayout";
import { ScrollToTop } from "./components/common/ScrollToTop";
import { useAuthStore } from "./state/auth";
import { NavigateSetter } from "./hooks/useRouter";
import Landing from "./pages/Landing";

export default function App() {
  const { isAuthenticated } = useAuthStore();

  const routes = useRoutes([
    {
      path: "/",
      element: <Landing />,
    },
    {
      element: isAuthenticated ? <AppLayout /> : <Navigate to="/signin" />,
      children: [
        { path: "/dashboard", element: <Navigate to="/projects" replace /> },
        { path: "/profile", element: <UserProfiles /> },
        { path: "/projects/*", element: <Projects /> },
      ],
    },
    {
      path: "/signin",
      element: isAuthenticated ? <Navigate to="/projects" /> : <SignIn />,
    },
    {
      path: "/signup",
      element: isAuthenticated ? <Navigate to="/projects" /> : <SignUp />,
    },
    {
      path: "*",
      element: <NotFound />,
    },
  ]);

  // Smoothly fade out and remove the preloader when the app mounts
  useEffect(() => {
    const preloader = document.getElementById("preloader");
    if (preloader) {
      setTimeout(() => {
        preloader.style.opacity = "0";
        preloader.style.visibility = "hidden";
        setTimeout(() => preloader.remove(), 500); // 500ms for transition
      }, 300); // Optional small hardcode delay so it doesn't flash infinitely fast
    }
  }, []);

  return (  
    <>
      <Toaster richColors position="top-right" />
      <NavigateSetter />
      <ScrollToTop />
      {routes}
    </>
  );
}
