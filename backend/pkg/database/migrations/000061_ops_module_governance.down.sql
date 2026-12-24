-- Down migration intentionally leaves business data untouched: disabling or
-- removing the governance tables must never delete module configuration rows.
-- The tables are dropped only by an explicit operator decision outside this
-- module's lifecycle.
SELECT 1;
