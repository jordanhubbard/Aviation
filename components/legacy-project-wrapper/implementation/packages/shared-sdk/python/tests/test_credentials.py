import os
import json
from pathlib import Path
import tempfile
import unittest
from aviation.credentials import CredentialStoreClient, CredentialError

class CredentialsTest(unittest.TestCase):
    def helper(self, directory, text, mode=0o700):
        path=Path(directory)/'client';path.write_text('#!/usr/bin/env python3\n'+text);path.chmod(mode);return str(path)
    def test_identity_stdin_and_tombstone(self):
        with tempfile.TemporaryDirectory() as temp:
            helper=self.helper(temp,"import json,sys\nr=json.load(sys.stdin)\nassert r['key']=='TOKEN' and len(sys.argv)==1\nprint(json.dumps({'schema':'aviation/credential-response@1','data':{'service':'flight-tracker','found':False,'revision':3}}))")
            client=CredentialStoreClient(helper,expected_service='flight-tracker')
            self.assertEqual(client.get('TOKEN')['revision'],3)
            with self.assertRaises(CredentialError):CredentialStoreClient(helper,expected_service='weather-briefing').get('TOKEN')
    def test_bad_output_and_modes(self):
        with tempfile.TemporaryDirectory() as temp:
            for text in ["print('x'*300000)","print('[]')","import sys\nprint('fixture-private-value',file=sys.stderr)\nsys.exit(1)"]:
                helper=self.helper(temp,text)
                with self.assertRaises(CredentialError) as error:CredentialStoreClient(helper).get('TOKEN')
                self.assertNotIn('fixture-private-value',str(error.exception))
            helper=self.helper(temp,'print(1)',0o777)
            with self.assertRaises(CredentialError):CredentialStoreClient(helper).get('TOKEN')

    def test_atomic_alias_selection_metadata(self):
        cases=[{'found':False,'revision':1}, {'found':False,'revision':1,'key':'FOREIGN'},
               {'found':False,'revision':0,'key':'TOKEN'}, {'found':False,'revision':1,'key':'TOKEN'}]
        with tempfile.TemporaryDirectory() as temp:
            for data in cases:
                reply=json.dumps({'schema':'aviation/credential-response@1','data':data})
                helper=self.helper(temp,'print('+repr(reply)+')')
                client=CredentialStoreClient(helper)
                if data.get('key')=='TOKEN' and data['revision']==1:
                    self.assertEqual(client.resolve(['TOKEN','ALIAS']),data)
                else:
                    with self.assertRaises(CredentialError):client.resolve(['TOKEN','ALIAS'])

if __name__=='__main__':unittest.main()
