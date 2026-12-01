"""
Python client for the Aviation keystore.

This module provides a Python interface to the Aviation monorepo's
encrypted keystore for managing secrets and API keys.
"""

import os
import subprocess
import json
from typing import Optional, List, Dict
from pathlib import Path


class KeystoreError(Exception):
    """Base exception for keystore operations."""
    pass


class SecretNotFoundError(KeystoreError):
    """Raised when a required secret is not found."""
    pass


class SecretLoader:
    """
    Python client for loading secrets from the Aviation keystore.
    
    This class provides a clean Python interface to the encrypted keystore,
    with automatic fallback to environment variables for backward compatibility.
    
    Example:
        >>> secrets = SecretLoader('my-service')
        >>> api_key = secrets.get_required('API_KEY')
        >>> port = secrets.get_with_default('PORT', '5000')
    """
    
    def __init__(
        self,
        service_name: str,
        keystore_path: Optional[str] = None,
        fallback_to_env: bool = True,
        npm_executable: str = "npm",
        node_executable: str = "node",
        bridge_path: Optional[str] = None
    ):
        """
        Initialize the secret loader.
        
        Args:
            service_name: Name of the service (e.g., 'flight-planner', 'flightschool')
            keystore_path: Optional path to keystore file (defaults to monorepo root)
            fallback_to_env: Whether to fall back to environment variables if secret not found
            npm_executable: Path to npm executable (defaults to 'npm')
        """
        self.service_name = service_name
        self.fallback_to_env = fallback_to_env
        self.npm_executable = npm_executable
        selected_bridge = bridge_path or os.environ.get("AVIATION_KEYSTORE_BRIDGE")
        self.bridge_path = Path(selected_bridge).resolve() if selected_bridge else None
        self.node_executable = node_executable
        self.isolated_run = os.environ.get("AVIATION_E2E_RUN_ID")
        if self.isolated_run is not None:
            try:
                from aviation.e2e import parse_e2e_run_id
                self.isolated_run = parse_e2e_run_id(self.isolated_run)
            except (ImportError, ValueError) as error:
                raise KeystoreError("Invalid isolated keystore identity") from error
            self.fallback_to_env = False
        self.keystore_path = Path(keystore_path).resolve() if keystore_path else None
        
        # Determine keystore root (monorepo root)
        if keystore_path:
            self.keystore_root = Path(keystore_path).parent
        else:
            # Try to find the monorepo root by looking for package.json with workspaces
            current = Path(__file__).resolve()
            for parent in current.parents:
                package_json = parent / "package.json"
                if package_json.exists():
                    try:
                        with open(package_json) as f:
                            data = json.load(f)
                            if "workspaces" in data:
                                self.keystore_root = parent
                                break
                    except (json.JSONDecodeError, IOError):
                        continue
            else:
                # Fallback to current directory
                self.keystore_root = Path.cwd()
        
        # Cache for secrets to avoid multiple subprocess calls
        self._cache: Dict[str, str] = {}
    
    def get(self, key: str, use_cache: bool = True) -> Optional[str]:
        """
        Get a secret value.
        
        Args:
            key: Secret key name
            use_cache: Whether to use cached value if available
            
        Returns:
            Secret value or None if not found
        """
        if os.environ.get('AVIATION_CREDENTIAL_CLIENT') and not os.environ.get('AVIATION_E2E_RUN_ID'):
            # Resolve the common SDK beside this package when it is not installed.
            import importlib.util
            sdk = Path(__file__).resolve().parents[2] / 'shared-sdk/python/aviation/credentials.py'
            spec = importlib.util.spec_from_file_location('aviation_local_credentials', sdk)
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            actor = os.environ.get('AVIATION_APP_ID') or self.service_name
            central_key = key if actor == self.service_name else self.service_name + '.' + key
            record = module.CredentialStoreClient(expected_service=actor).get(central_key)
            if record['found']:
                if not isinstance(record.get('value'), str):
                    raise KeystoreError('Credential value must be a string')
                return record['value']
            if record['revision'] > 0:
                return None  # A central tombstone revokes legacy/cache fallback.
        # Check cache first
        if use_cache and key in self._cache:
            return self._cache[key]
        
        # Try keystore
        try:
            value = self._get_from_keystore(key)
            if value is not None:
                self._cache[key] = value
                return value
        except KeystoreError:
            pass  # Continue to fallback
        
        # Fall back to environment variables if enabled
        if self.fallback_to_env:
            value = os.environ.get(key)
            if value is not None:
                return value
        
        return None
    
    def get_required(self, key: str) -> str:
        """
        Get a required secret value.
        
        Args:
            key: Secret key name
            
        Returns:
            Secret value
            
        Raises:
            SecretNotFoundError: If secret not found
        """
        value = self.get(key)
        if value is None:
            raise SecretNotFoundError(
                f"Required secret not found: {self.service_name}:{key}. "
                f"Please set it using: npm run keystore set {self.service_name} {key} <value>"
            )
        return value
    
    def get_with_default(self, key: str, default: str) -> str:
        """
        Get a secret with a default value.
        
        Args:
            key: Secret key name
            default: Default value if secret not found
            
        Returns:
            Secret value or default
        """
        value = self.get(key)
        return value if value is not None else default
    
    def has(self, key: str) -> bool:
        """
        Check if a secret exists.
        
        Args:
            key: Secret key name
            
        Returns:
            True if secret exists, False otherwise
        """
        return self.get(key) is not None
    
    def list_keys(self) -> List[str]:
        """
        List all keys for this service.
        
        Returns:
            List of secret key names
        """
        if self.isolated_run is not None and self.bridge_path is None:
            raise KeystoreError("Isolated keystore requires the compiled bridge")
        if self.bridge_path is not None:
            data = self._bridge("keys")
            keys = data.get("keys")
            if not isinstance(keys, list) or any(not isinstance(key, str) for key in keys):
                raise KeystoreError("Invalid keystore response")
            return keys
        try:
            result = subprocess.run(
                [self.npm_executable, "run", "keystore", "list", self.service_name],
                cwd=str(self.keystore_root),
                env=self._subprocess_env(),
                capture_output=True,
                text=True,
                check=False
            )
            
            if result.returncode == 0:
                # Parse the output to extract key names
                keys = []
                for line in result.stdout.split('\n'):
                    line = line.strip()
                    if line.startswith('•'):
                        key = line.lstrip('•').strip()
                        if key:
                            keys.append(key)
                return keys
            
            return []
        except Exception:
            return []
    
    def _get_from_keystore(self, key: str) -> Optional[str]:
        """
        Get a secret from the keystore using the CLI.
        
        Args:
            key: Secret key name
            
        Returns:
            Secret value or None if not found
            
        Raises:
            KeystoreError: If there's an error accessing the keystore
        """
        if self.isolated_run is not None and self.bridge_path is None:
            raise KeystoreError("Isolated keystore requires the compiled bridge")
        if self.bridge_path is not None:
            data = self._bridge("get", key=key)
            if "value" not in data:
                raise KeystoreError("Invalid keystore response")
            value = data["value"]
            if value is not None and not isinstance(value, str):
                raise KeystoreError("Invalid keystore response")
            return value
        try:
            result = subprocess.run(
                [self.npm_executable, "run", "keystore", "get", self.service_name, key],
                cwd=str(self.keystore_root),
                env=self._subprocess_env(),
                capture_output=True,
                text=True,
                check=False
            )
            
            if result.returncode == 0:
                # Parse the output - the value is on the last line
                lines = result.stdout.strip().split('\n')
                if len(lines) >= 2:
                    # The last line contains the value
                    return lines[-1].strip()
            
            return None
        except Exception as e:
            raise KeystoreError(f"Error accessing keystore: {e}")

    def _bridge(self, operation: str, **fields) -> dict:
        if self.bridge_path is None:
            raise KeystoreError("Configure AVIATION_KEYSTORE_BRIDGE for writes")
        request = {"schema": "aviation/keystore-request@1", "operation": operation,
                   "service": self.service_name, **fields}
        try:
            # A fresh explicitly selected store may not have a parent yet. The
            # Node provider creates it on writes; reads must not create it.
            cwd = self.keystore_root
            if self.keystore_path is not None and not cwd.is_dir():
                cwd = self.bridge_path.parent
            result = subprocess.run([self.node_executable, str(self.bridge_path)],
                input=json.dumps(request), cwd=str(cwd),
                env=self._subprocess_env(), capture_output=True, text=True,
                check=False, timeout=15)
            response = json.loads(result.stdout)
            if (result.returncode != 0 or not isinstance(response, dict)
                    or response.get("schema") != "aviation/keystore-response@1"
                    or response.get("ok") is not True or response.get("operation") != operation
                    or not isinstance(response.get("data"), dict)):
                raise KeystoreError("Keystore operation failed")
            return response["data"]
        except KeystoreError:
            raise
        except Exception as error:
            raise KeystoreError("Keystore operation failed") from error

    def set(self, key: str, value: str) -> None:
        """Persist through the compiled SDK provider; never send secrets in argv."""
        self._bridge("set", key=key, value=value)
        self._cache[key] = value

    def delete(self, key: str) -> bool:
        data = self._bridge("delete", key=key)
        if not isinstance(data.get("deleted"), bool):
            raise KeystoreError("Invalid keystore response")
        self._cache.pop(key, None)
        return data["deleted"]

    def entries(self) -> List[Dict]:
        """Return redacted ownership metadata, never secret values."""
        entries = self._bridge("entries").get("entries")
        if not isinstance(entries, list) or any(not isinstance(entry, dict) or "value" in entry for entry in entries):
            raise KeystoreError("Invalid keystore response")
        return entries

    def _subprocess_env(self) -> Dict[str, str]:
        """Return the CLI environment, including an explicitly selected store."""
        env = dict(os.environ)
        if self.isolated_run is not None:
            env["AVIATION_E2E_RUN_ID"] = self.isolated_run
        else:
            env.pop("AVIATION_E2E_RUN_ID", None)
        if self.keystore_path is not None:
            env["KEYSTORE_PATH"] = str(self.keystore_path)
        return env
    
    def clear_cache(self):
        """Clear the internal cache."""
        self._cache.clear()


def create_secret_loader(
    service_name: str,
    **kwargs
) -> SecretLoader:
    """
    Create a secret loader for a service.
    
    Args:
        service_name: Name of the service
        **kwargs: Additional arguments passed to SecretLoader
        
    Returns:
        SecretLoader instance
        
    Example:
        >>> secrets = create_secret_loader('flight-planner')
        >>> api_key = secrets.get('OPENWEATHER_API_KEY')
    """
    return SecretLoader(service_name, **kwargs)


# Convenience function for quick secret access
def get_secret(service_name: str, key: str, default: Optional[str] = None) -> Optional[str]:
    """
    Quick helper to get a single secret.
    
    Args:
        service_name: Name of the service
        key: Secret key name
        default: Optional default value
        
    Returns:
        Secret value, default, or None
        
    Example:
        >>> api_key = get_secret('flight-planner', 'OPENWEATHER_API_KEY', 'fallback-key')
    """
    loader = SecretLoader(service_name)
    if default is not None:
        return loader.get_with_default(key, default)
    return loader.get(key)

