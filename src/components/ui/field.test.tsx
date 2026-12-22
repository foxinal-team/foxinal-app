import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Field, FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

describe("Field", () => {
  it("opens field help from the question-mark control", async () => {
    const user = userEvent.setup();
    render(
      <Field
        label="Type"
        htmlFor="tunnel-kind"
        helpTitle="Tunnel type"
        help={<p>Local forwards a port on this Mac.</p>}
      >
        <Input id="tunnel-kind" />
      </Field>,
    );

    await user.click(screen.getByRole("button", { name: "About Type" }));
    expect(screen.getByText("Tunnel type")).toBeInTheDocument();
    expect(
      screen.getByText("Local forwards a port on this Mac."),
    ).toBeInTheDocument();
  });

  it("renders the error under the control", () => {
    render(
      <Field label="Address" htmlFor="host-address" error="Enter a hostname or IP address.">
        <Input id="host-address" />
      </Field>,
    );

    const error = screen.getByRole("alert");
    const input = screen.getByLabelText("Address");
    expect(error).toHaveTextContent("Enter a hostname or IP address.");
    expect(error).toHaveAttribute("id", "host-address-error");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", "host-address-error");
    expect(input.compareDocumentPosition(error)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("hides the error when the field is valid", () => {
    render(
      <Field label="Address" htmlFor="host-address">
        <Input id="host-address" />
      </Field>,
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("associates a secondary hint with the control", () => {
    render(
      <Field
        label="Password"
        htmlFor="host-password"
        hint="Optional. Leave blank to be prompted when connecting."
      >
        <Input id="host-password" type="password" />
      </Field>,
    );

    const input = screen.getByLabelText("Password");
    expect(input).toHaveAttribute("aria-describedby", "host-password-hint");
    expect(screen.getByText("Optional. Leave blank to be prompted when connecting.")).toHaveAttribute(
      "id",
      "host-password-hint",
    );
  });

  it("replaces the hint with an error while invalid", () => {
    render(
      <Field
        label="Address"
        htmlFor="host-address"
        hint="Hostname or IP"
        error="Enter a hostname or IP address."
      >
        <Input id="host-address" />
      </Field>,
    );

    expect(screen.queryByText("Hostname or IP")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a hostname or IP address.",
    );
  });

  it("renders a group error under the controls", () => {
    render(
      <FieldGroup legend="Run with sudo on" htmlFor="sudo-targets" error="Select source or destination.">
        <label>
          <input type="checkbox" /> Source
        </label>
      </FieldGroup>,
    );
    const error = screen.getByRole("alert");
    expect(error).toHaveTextContent("Select source or destination.");
    expect(screen.getByText("Run with sudo on").compareDocumentPosition(error)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
});
