// documenso-style fixture for the JSX ARIA/role/label fixer bridge (issue #156).
// Each element carries exactly one deterministic defect the static-JSX path
// should now auto-fix, plus a dynamic case that must be left untouched.
export function BrokenAria({ dynamicRole }: { dynamicRole: string }) {
  return (
    <div>
      {/* 4.1.2: invalid ARIA role -> role stripped */}
      <div role="buton">invalid role</div>

      {/* 4.1.2: invalid ARIA attribute name -> attribute stripped */}
      <div aria-foobar="x">invalid aria prop</div>

      {/* 4.1.2: aria-* not supported by the role -> attribute stripped */}
      <div role="button" aria-valuenow="3">unsupported aria prop</div>

      {/* 1.3.1: unlabeled input adjacent to a <label> -> htmlFor/id wired up */}
      <label>Full Name</label>
      <input type="text" />

      {/* Dynamic role: jsx-a11y does not flag it and we must not strip it */}
      <div role={dynamicRole}>dynamic role, left untouched</div>
    </div>
  );
}
