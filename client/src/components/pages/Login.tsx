import React, { useState } from "react";
import { Link } from "react-router-dom";
import { LOGIN_MESSAGE_STORAGE_KEY, REDIRECT_STORAGE_KEY } from "../../api";
import { useServerBranding } from "../../api/hooks/useServerBranding";
import { getLandingPage } from "../../constants/navigation";
import { useAuth } from "../../hooks/useAuth";
import { useTheme } from "../../themes/useTheme";
import { withBase } from "../../utils/basePath";
import Button from "../ui/Button";

const Login = () => {
  const { data: branding } = useServerBranding();
  const { login } = useAuth();
  const { theme } = useTheme();
  const [credentials, setCredentials] = useState({
    username: "",
    password: "",
  });
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  // A one-time notice left by redirectToLogin (a session that expired while
  // a video was paused); read once and cleared
  const [notice] = useState(() => {
    const message = sessionStorage.getItem(LOGIN_MESSAGE_STORAGE_KEY);
    if (message) sessionStorage.removeItem(LOGIN_MESSAGE_STORAGE_KEY);
    return message ?? "";
  });

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");

    try {
      const result = await login(credentials);

      if (result.success) {
        // Check for saved redirect URL (takes priority over preference)
        const redirectUrl = sessionStorage.getItem(REDIRECT_STORAGE_KEY);
        if (redirectUrl) {
          sessionStorage.removeItem(REDIRECT_STORAGE_KEY);
          window.location.href = withBase(redirectUrl);
        } else {
          // Use landing page preference if available
          const destination = getLandingPage(result.landingPagePreference);
          window.location.href = withBase(destination);
        }
      } else {
        setError(result.error || "Login failed");
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCredentials({
      ...credentials,
      [e.target.name]: e.target.value,
    });
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8"
      style={{
        backgroundColor: theme?.properties?.["--bg-primary"] || "#0f0f0f",
      }}
    >
      <div className="max-w-md w-full space-y-8">
        <div>
          <h1
            className="mt-6 text-center text-3xl font-extrabold"
            style={{
              color: theme?.properties?.["--text-primary"] || "#ffffff",
            }}
          >
            {branding?.displayName ?? "Peek Stash Browser"}
          </h1>
          <p
            className="mt-2 text-center text-sm"
            style={{
              color: theme?.properties?.["--text-secondary"] || "#b3b3b3",
            }}
          >
            Sign in to your account
          </p>
        </div>

        {notice && (
          <div
            role="status"
            className="text-sm text-center"
            style={{ color: "var(--text-secondary)" }}
          >
            {notice}
          </div>
        )}

        <form className="mt-8 space-y-6" onSubmit={(e) => void handleSubmit(e)}>
          <div className="rounded-md shadow-sm -space-y-px">
            <div>
              <label htmlFor="username" className="sr-only">
                Username
              </label>
              <input
                id="username"
                name="username"
                type="text"
                required
                value={credentials.username}
                onChange={handleChange}
                className="relative block w-full px-3 py-2 border rounded-t-md placeholder-gray-500 focus:outline-none focus:ring-2 focus:z-10 sm:text-sm"
                style={{
                  backgroundColor:
                    theme?.properties?.["--bg-card"] || "#1f1f1f",
                  borderColor:
                    theme?.properties?.["--border-color"] || "#404040",
                  color: theme?.properties?.["--text-primary"] || "#ffffff",
                }}
                placeholder="Username"
              />
            </div>
            <div>
              <label htmlFor="password" className="sr-only">
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                required
                value={credentials.password}
                onChange={handleChange}
                className="relative block w-full px-3 py-2 border rounded-b-md placeholder-gray-500 focus:outline-none focus:ring-2 focus:z-10 sm:text-sm"
                style={{
                  backgroundColor:
                    theme?.properties?.["--bg-card"] || "#1f1f1f",
                  borderColor:
                    theme?.properties?.["--border-color"] || "#404040",
                  color: theme?.properties?.["--text-primary"] || "#ffffff",
                }}
                placeholder="Password"
              />
            </div>
          </div>

          {error && (
            <div className="text-red-500 text-sm text-center">{error}</div>
          )}

          <div>
            <Button
              type="submit"
              variant="primary"
              fullWidth
              loading={isLoading}
            >
              Sign in
            </Button>
          </div>

          <div className="text-center">
            <Link
              to="/forgot-password"
              className="text-sm hover:underline"
              style={{
                color: theme?.properties?.["--text-muted"] || "#808080",
              }}
            >
              Forgot your password?
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
};

export default Login;
