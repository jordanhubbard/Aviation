"""
Python client for the Aviation keystore.

This module provides a Python interface to the Aviation monorepo's
encrypted keystore for managing secrets and API keys.
"""

import os
import re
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
    
    def _central_client(self):
        if not os.environ.get('AVIATION_CREDENTIAL_CLIENT') or self.isolated_run is not None:
            return None
        try:
            import importlib.util
            sdk = Path(__file__).resolve().parents[2] / 'shared-sdk/python/aviation/credentials.py'
            spec = importlib.util.spec_from_file_location('aviation_local_credentials', sdk)
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            actor = os.environ.get('AVIATION_APP_ID') or self.service_name
            return module.CredentialStoreClient(expected_service=actor)
        except Exception as error:
            raise KeystoreError('Credential provider is unavailable') from error

    def _central_key(self, key):
        actor = os.environ.get('AVIATION_APP_ID') or self.service_name
        return key if actor == self.service_name else self.service_name + '.' + key

    def resolve(self, key: str, aliases=(), *, use_cache: bool = True) -> Dict:
        """Resolve one bounded alias group; retain central revocation authority."""
        valid = lambda name: isinstance(name, str) and re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,127}', name) is not None
        if not valid(key) or not isinstance(aliases, (list, tuple)) or len(aliases) > 16 or any(not valid(name) for name in aliases):
            raise KeystoreError('Invalid credential alias group')
        client = self._central_client()
        if client is not None:
            names = list(dict.fromkeys([self._central_key(key), *aliases]))
            try:
                record = client.resolve(names)
            except Exception as error:
                raise KeystoreError('Credential provider is unavailable') from error
            if record['revision'] > 0:
                if not record['found']:
                    return {'managed': True}
                if not isinstance(record.get('value'), str):
                    raise KeystoreError('Credential value must be a string')
                return {'managed': True, 'value': record['value']}
        if use_cache and key in self._cache:
            return {'managed': False, 'value': self._cache[key]}
        if self.bridge_path is not None:
            data = self._bridge('resolve', key=key, aliases=list(aliases))
            if type(data.get('managed')) is not bool or ('value' in data and not isinstance(data['value'], str)):
                raise KeystoreError('Invalid credential resolution')
            if data['managed'] or 'value' in data:
                if not data['managed'] and not aliases and 'value' in data:
                    self._cache[key] = data['value']
                return data
        else:
            if self.isolated_run is not None:
                raise KeystoreError('Isolated keystore requires the compiled bridge')
            if use_cache and key in self._cache:
                return {'managed': False, 'value': self._cache[key]}
            try:
                value = self._get_from_keystore(key)
                if value is not None:
                    self._cache[key] = value
                    return {'managed': False, 'value': value}
                actor = os.environ.get('AVIATION_APP_ID') or self.service_name
                for name in aliases:
                    if actor != self.service_name:
                        owner = SecretLoader(actor, keystore_path=str(self.keystore_path) if self.keystore_path else None,
                                             fallback_to_env=False, npm_executable=self.npm_executable,
                                             node_executable=self.node_executable)
                        candidate = owner.resolve(name, use_cache=use_cache)
                        if candidate['managed'] or 'value' in candidate:
                            return candidate
                    value = self._get_from_keystore(name)
                    if value is not None:
                        return {'managed': False, 'value': value}
            except KeystoreError:
                if client is not None:
                    raise
        if self.fallback_to_env:
            for name in [key, *aliases]:
                value = os.environ.get(name)
                if value is not None:
                    return {'managed': False, 'value': value}
        return {'managed': False}

    def get(self, key: str, use_cache: bool = True) -> Optional[str]:
        if self.isolated_run is not None and self.bridge_path is None:
            return None  # Optional legacy getter never probes a non-fixture provider.
        try:
            return self.resolve(key, use_cache=use_cache).get('value')
        except KeystoreError:
            if self.isolated_run is not None or os.environ.get('AVIATION_CREDENTIAL_CLIENT'):
                raise
            return os.environ.get(key) if self.fallback_to_env else None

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
        result = self.resolve(key)
        if result['managed'] and 'value' not in result:
            raise SecretNotFoundError('Credential has been revoked')
        return result.get('value', default)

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
        client = self._central_client()
        if client is None or self.bridge_path is not None:
            return self._legacy_list_keys()
        try:
            entries = client.entries()
        except Exception as error:
            raise KeystoreError('Credential metadata is unavailable') from error
        actor = os.environ.get('AVIATION_APP_ID') or self.service_name
        prefix = '' if actor == self.service_name else self.service_name + '.'
        managed = {entry['key']: entry for entry in entries}
        keys = {entry['key'][len(prefix):] for entry in entries if entry['found'] and entry['key'].startswith(prefix)}
        for key in self._legacy_list_keys():
            if self._central_key(key) not in managed:
                keys.add(key)
        return sorted(keys)

    def _legacy_list_keys(self) -> List[str]:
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
        """Persist one CAS update; never pass values in argv or retry a conflict."""
        if not isinstance(value, str) or not value or len(value.encode('utf-8')) > 16384:
            raise KeystoreError('Invalid credential value')
        client = self._central_client()
        if client is not None:
            try:
                name = self._central_key(key)
                previous = client.get(name)
                client.put(name, value, previous['revision'])
            except Exception as error:
                raise KeystoreError('Credential update failed') from error
        else:
            self._bridge('set', key=key, value=value)
            self._cache[key] = value
            return
        self._cache.pop(key, None)

    def delete(self, key: str) -> bool:
        client = self._central_client()
        if client is not None:
            try:
                name = self._central_key(key)
                previous = client.get(name)
                client.delete(name, previous['revision'])
                self._cache.pop(key, None)
                return previous['found']
            except Exception as error:
                raise KeystoreError('Credential deletion failed') from error
        data = self._bridge('delete', key=key)
        if not isinstance(data.get('deleted'), bool):
            raise KeystoreError('Invalid keystore response')
        self._cache.pop(key, None)
        return data['deleted']

    def entries(self) -> List[Dict]:
        """Return redacted ownership metadata, never secret values."""
        client = self._central_client()
        if client is not None:
            actor = os.environ.get('AVIATION_APP_ID') or self.service_name
            try:
                return [{'service': actor, 'key': entry['key'], 'revision': entry['revision']}
                        for entry in client.entries() if entry['found']]
            except Exception as error:
                raise KeystoreError('Credential metadata is unavailable') from error
        entries = self._bridge('entries').get('entries')
        if not isinstance(entries, list) or any(not isinstance(entry, dict) or 'value' in entry for entry in entries):
            raise KeystoreError('Invalid keystore response')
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

