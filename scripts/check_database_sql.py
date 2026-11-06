"""Parse proposed SQL without connecting to PostgreSQL or applying migrations."""

from pathlib import Path

from pglast import ast, parse_plpgsql, parse_sql, visitors
from pglast.stream import RawStream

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
    paths += sorted((ROOT / "tests/migration-rehearsal").glob("*.sql"))
    if not paths:
        raise SystemExit("No SQL files found")
    for path in paths:
        sql = path.read_text()
        statements = parse_sql(sql)
        BodyParser()(statements)
        # parse_plpgsql expects PL/pgSQL function definitions, not SQL-standard
        # CREATE FUNCTION ... RETURN expressions (which can abort its C parser).
        # Parse every PL/pgSQL definition independently while parse_sql checks
        # the complete migration and test SQL above.
        for statement in statements:
            node = statement.stmt
            if isinstance(node, ast.CreateFunctionStmt):
                options = {option.defname: option.arg for option in node.options}
                language = options.get("language")
                if language is not None and language.sval.lower() == "plpgsql":
                    parse_plpgsql(RawStream()(node) + ";")
        print(f"Parsed {path.relative_to(ROOT)} ({len(statements)} statements)")
    print("Syntax checks passed; no database connection or migration execution.")


if __name__ == "__main__":
    main()
