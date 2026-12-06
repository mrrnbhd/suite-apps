import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NewerDocument } from "./NewerDocument";

/**
 * The page a person sees when a document is too new for this build.
 *
 * It exists because the alternative was silence over a corrupted file: the old
 * boot stamped the newer schema down and saved it back. The sentence names both
 * versions, and there is no button, because nothing this build can do makes it
 * able to read a schema it does not know.
 */
describe("NewerDocument", () => {
  it("names both versions and promises the file was not changed", () => {
    render(<NewerDocument found={7} supported={6} />);

    expect(screen.getByTestId("newer-document")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /newer Suite/u })).toBeTruthy();
    expect(screen.getByText(/schema 7/u)).toBeTruthy();
    expect(screen.getByText(/up to 6/u)).toBeTruthy();
    expect(screen.getByText(/has not been changed/u)).toBeTruthy();
  });

  it("carries the two numbers as data, so a device assertion can read them", () => {
    const { container } = render(<NewerDocument found={9} supported={6} />);
    const page = container.querySelector('[data-testid="newer-document"]');
    expect(page?.getAttribute("data-schema-found")).toBe("9");
    expect(page?.getAttribute("data-schema-supported")).toBe("6");
  });
});
