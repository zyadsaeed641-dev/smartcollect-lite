"""Parse proposed SQL without connecting to PostgreSQL or applying migrations."""

from pathlib import Path

from pglast import ast, parse_plpgsql, parse_sql, visitors

ROOT = Path(__file__).resolve().parents[1]


class BodyParser(visitors.Visitor):
    """Check dollar-quoted function bodies and SQL strings passed to pgTAP."""

    def visit_CreateFunctionStmt(self, _ancestors, node):
        options = {option.defname: option.arg for option in node.options}
        if options["language"].sval == "sql" and "as" in options:
            # SQL-standard RETURN bodies are parsed by the enclosing parse_sql.
            # Only AS string bodies require an additional parse here.
            parse_sql(options["as"][0].sval)

    def visit_FuncCall(self, _ancestors, node):
        name = node.funcname[-1].sval
        sql_args = {"lives_ok": 1, "throws_ok": 1, "results_eq": 2}.get(name, 0)
        for argument in (node.args or ())[:sql_args]:
            if isinstance(argument, ast.A_Const) and isinstance(argument.val, ast.String):
                parse_sql(argument.val.sval)


def main():
    paths = sorted((ROOT / "supabase/migrations").glob("*.sql"))
    paths += sorted((ROOT / "supabase/tests/database").glob("*.sql"))
    if not paths:
        raise SystemExit("No SQL files found")
    for path in paths:
        sql = path.read_text()
        statements = parse_sql(sql)
        BodyParser()(statements)
        parse_plpgsql(sql)
        print(f"Parsed {path.relative_to(ROOT)} ({len(statements)} statements)")
    print("Syntax checks passed; no database connection or migration execution.")


if __name__ == "__main__":
    main()
