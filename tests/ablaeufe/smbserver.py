import sys
from impacket import ntlm
from impacket.smbserver import SimpleSMBServer
s = SimpleSMBServer(listenAddress="127.0.0.1", listenPort=4456)
s.addShare("PROJEKTE", sys.argv[1], "")
import os; os.makedirs(sys.argv[1] + "_benutzer", exist_ok=True)
s.addShare("BENUTZER", sys.argv[1] + "_benutzer", "")
s.setSMB2Support(True)
s.addCredential("bauportal", 0, ntlm.compute_lmhash("geheim-geheim"), ntlm.compute_nthash("geheim-geheim"))
s.start()
