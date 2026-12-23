"""Command line of the project."""

import typer

from direksiyon import __version__, provenance

app = typer.Typer(no_args_is_help=True, add_completion=False, pretty_exceptions_enable=False)


@app.callback()
def main() -> None:
    """Train, evaluate and export a policy that drives unseen tracks."""


@app.command()
def info() -> None:
    """Print the version and the record that results carry."""
    typer.echo(f"direksiyon {__version__}")
    typer.echo(provenance.collect().model_dump_json(indent=2))
