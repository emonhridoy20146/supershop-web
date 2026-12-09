import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { ErrorState } from "./states";

const FORBIDDEN = 403;
const UNAVAILABLE = 503;

describe("ErrorState", () => {
  it("says the network is refused, not the person, and keeps Try again (06 §12a)", () => {
    const error = new ApiError(
      FORBIDDEN,
      "FORBIDDEN",
      "This network is not allowed for the back office",
      { rule: "IP_NOT_ALLOWED" },
      "req-1",
    );
    render(<ErrorState error={error} onRetry={vi.fn()} />);
    expect(screen.getByText("This network is not allowed")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("hides Try again when the person may not see the page", () => {
    const error = new ApiError(FORBIDDEN, "FORBIDDEN", "No permission", null, null);
    render(<ErrorState error={error} onRetry={vi.fn()} />);
    expect(screen.getByText("You do not have access to this")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("names a service that is down for a while (8.2b)", () => {
    const error = new ApiError(UNAVAILABLE, "UNAVAILABLE", "Try again in a minute", null, null);
    render(<ErrorState error={error} onRetry={vi.fn()} />);
    expect(screen.getByText("Temporarily unavailable")).toBeTruthy();
  });
});
