# Genera app-release-bundle.aab firmado: rehace el proyecto de Bubblewrap, le añade lo nativo
# (native-login/apply.mjs) y compila. Se ejecuta desde PowerShell: .\build-native.ps1
Remove-Item Env:NoDefaultCurrentDirectoryInExePath -ErrorAction SilentlyContinue
Set-Location $PSScriptRoot

# Contraseñas del almacén de claves: se piden una vez y se guardan cifradas con DPAPI (solo tu
# usuario de Windows en este PC puede descifrarlas). Bubblewrap las lee de estas variables, que
# solo existen mientras dura este script. Para cambiarlas, borra android\.claves-firma.
$claves = Join-Path $PSScriptRoot '.claves-firma'
if (-not (Test-Path $claves)) {
    $almacen = Read-Host 'Contraseña del almacén de claves (keystore)' -AsSecureString
    $clave = Read-Host 'Contraseña de la clave (key)' -AsSecureString
    @(
        (ConvertFrom-SecureString $almacen),
        (ConvertFrom-SecureString $clave)
    ) | Set-Content -Path $claves -Encoding ascii
}
$guardadas = Get-Content -Path $claves
$env:BUBBLEWRAP_KEYSTORE_PASSWORD = [System.Net.NetworkCredential]::new('', (ConvertTo-SecureString $guardadas[0])).Password
$env:BUBBLEWRAP_KEY_PASSWORD = [System.Net.NetworkCredential]::new('', (ConvertTo-SecureString $guardadas[1])).Password

try {
    bubblewrap update --skipVersionUpgrade
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    node native-login/apply.mjs
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    bubblewrap build --skipPwaValidation
} finally {
    Remove-Item Env:BUBBLEWRAP_KEYSTORE_PASSWORD, Env:BUBBLEWRAP_KEY_PASSWORD -ErrorAction SilentlyContinue
}
