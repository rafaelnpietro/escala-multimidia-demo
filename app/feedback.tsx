export function Feedback({ message, error }: { message?: string; error?: string }) {
  return <>{message && <p role="status" className="notice">{message}</p>}
    {error && <p role="alert" className="notice error">{error}</p>}</>;
}
