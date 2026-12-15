import sys
from impacket import ntlm
from impacket.smbserver import SimpleSMBServer
# wie Windows und Samba (14.12.2026): eine fehlende Datei meldet STATUS_OBJECT_NAME_NOT_FOUND – impacket meldet STATUS_NO_SUCH_FILE,
# daran scheitert das Umbenennen von smbprotocol (es prüft vorher, ob das Ziel fehlt)
from impacket import smbserver as _s
_anlegen = _s.SMB2Commands.smb2Create
def _wie_windows(connId, smbServer, recvPacket):
    r = _anlegen(connId, smbServer, recvPacket)
    return (r[0], r[1], _s.STATUS_OBJECT_NAME_NOT_FOUND) if r[2] == _s.STATUS_NO_SUCH_FILE else r
_s.SMB2Commands.smb2Create = staticmethod(_wie_windows)
s = SimpleSMBServer(listenAddress="127.0.0.1", listenPort=4456)
s.addShare("PROJEKTE", sys.argv[1], "")
import os; os.makedirs(sys.argv[1] + "_benutzer", exist_ok=True)
s.addShare("BENUTZER", sys.argv[1] + "_benutzer", "")
s.setSMB2Support(True)
s.addCredential("bauportal", 0, ntlm.compute_lmhash("geheim-geheim"), ntlm.compute_nthash("geheim-geheim"))
s.start()
