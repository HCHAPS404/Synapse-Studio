"""Daemon configuration from environment variables (never hard-coded) and a local file.

The daemon runs on a PC or a Raspberry Pi 5. It works with no cloud: when `relay_url` is
unset it runs in local LAN mode, serving the PWA and relaying on the LAN only. Secrets
(the service token) come from the environment or a file the operator controls, never a
literal in code.
"""

from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class DaemonSettings(BaseSettings):
    """Edge daemon settings. Values come from env vars prefixed with SYNAPSE_DAEMON_."""

    model_config = SettingsConfigDict(env_prefix="SYNAPSE_DAEMON_", env_file=".env", extra="ignore")

    name: str = Field(default="daemon", description="Daemon name shown in the cell")
    cell_id: str = Field(default="", description="Cell this daemon serves; set at pairing")

    # Cloud relay. Unset or empty means local LAN mode (no cloud).
    relay_url: str | None = Field(
        default=None, description="wss URL of the Core API relay, e.g. wss://host/v1/relay"
    )
    api_base_url: str | None = Field(
        default=None, description="https base URL of the Core API for pairing and uploads"
    )
    service_token: SecretStr | None = Field(
        default=None, description="Daemon service token (svc_...) obtained at pairing"
    )

    # Relay client behaviour.
    heartbeat_interval_s: float = Field(default=5.0, gt=0, description="deployment_status period")
    reconnect_min_s: float = Field(default=1.0, gt=0, description="First reconnect backoff")
    reconnect_max_s: float = Field(default=30.0, gt=0, description="Reconnect backoff ceiling")
    ping_interval_s: float = Field(default=15.0, gt=0, description="Client ping when idle")

    # Local LAN server for the PWA and offline relay.
    lan_host: str = Field(default="0.0.0.0", description="Address the LAN server binds")  # noqa: S104
    lan_port: int = Field(default=8787, ge=1, le=65535, description="LAN server port")
    pwa_dir: str | None = Field(
        default=None, description="Folder of the built PWA to serve on the LAN"
    )

    # Signed packages (E5.2) and deployments (E5.4).
    trusted_keys: list[str] = Field(
        default_factory=list, description="Base64 Ed25519 public keys the daemon trusts"
    )
    quarantine_dir: str | None = Field(
        default=None, description="Where rejected packages are kept; default: <work>/quarantine"
    )
    work_dir: str | None = Field(
        default=None, description="Daemon state and package directory; default: ./daemon-data"
    )
    require_distinct_confirmers: bool = Field(
        default=False, description="Two deployment confirmations must be different people"
    )

    # Local control API (scripts, Neuron, the web UI call commands through it). Loopback by
    # default; binding any other address requires a token.
    control_host: str = Field(default="127.0.0.1", description="Address the control API binds")
    control_port: int = Field(default=8788, ge=0, le=65535, description="Control API port")
    control_token: SecretStr | None = Field(
        default=None, description="Bearer token required by the control API for commands"
    )
    targets_file: str | None = Field(
        default=None, description="TOML file declaring the controllers (targets) to connect"
    )

    # E-STOP (E5.10). The input is read-only; the software E-STOP is supplementary.
    estop_input: str | None = Field(
        default=None, description="Configured digital input the daemon reads the E-STOP from"
    )

    # Black box (E6.1). The ring buffer window and the window frozen around a fault.
    blackbox_window_s: float = Field(
        default=30.0, gt=0, description="Seconds of samples/events kept in the ring buffer"
    )
    blackbox_pre_s: float = Field(
        default=10.0, ge=0, description="Seconds before a fault kept in a record"
    )
    blackbox_post_s: float = Field(
        default=5.0, ge=0, description="Seconds after a fault kept in a record"
    )
    blackbox_db: str | None = Field(
        default=None, description="SQLite file for black box records; default: <work>/blackbox.db"
    )

    def blackbox_path(self) -> Path:
        """The local SQLite file that holds black box records across restarts."""
        if self.blackbox_db:
            return Path(self.blackbox_db)
        return self.work_path() / "blackbox.db"

    def is_local_mode(self) -> bool:
        """True when no cloud relay is configured: the daemon runs on the LAN only."""
        return not (self.relay_url and self.service_token)

    def work_path(self) -> Path:
        """The daemon state directory, created on demand by callers that write to it."""
        return Path(self.work_dir) if self.work_dir else Path("daemon-data")

    def quarantine_path(self) -> Path:
        """Where a package that fails verification is kept and never applied."""
        if self.quarantine_dir:
            return Path(self.quarantine_dir)
        return self.work_path() / "quarantine"


@lru_cache
def get_settings() -> DaemonSettings:
    """Cached settings instance."""
    return DaemonSettings()
