"""Prueba aislada. Solo se analiza el archivo de configuración de Hosting."""
from pathlib import Path
import re,hashlib,base64
import ast
from textwrap import dedent

workflow=Path('.github/workflows/github-pages.yml').read_text()
source=dedent(workflow.split("          cache_header = ",1)[1].split("          Path('firebase.json')",1)[0].split('\n',1)[1])
# La versión de prueba incluye un script de carga y otro de inicialización.
html='<script src="normal.js"></script><script>iniciar()</script>'
env={'cache_header':{'key':'Cache-Control','value':'no-cache'},'index':type('Example',(),{'read_text':lambda *args,**kwargs:html})()}
body=ast.parse(source)
assert all(isinstance(node,(ast.Import,ast.ImportFrom,ast.Assign)) for node in body.body)
exec(compile(body,'config','exec'),env)
headers=env['hosting']['headers']
universal={k['key']:k['value'] for h in headers if h['source']=='**' for k in h['headers']}
assert universal['X-Content-Type-Options']=='nosniff'
assert universal['Referrer-Policy']=='no-referrer'
assert universal['X-Frame-Options']=='DENY'
policy=universal['Content-Security-Policy']
assert "frame-ancestors 'none'" in policy
script=policy.split('script-src ',1)[1].split(';')[0]
assert "'unsafe-inline'" not in script and "'unsafe-eval'" not in script
assert 'sha256-'+base64.b64encode(hashlib.sha256(b'iniciar()').digest()).decode() in script
assert all(any(k['value']=='no-cache' for k in h['headers']) for h in headers if h['source']!='**')
print('Cabeceras de Hosting y huella de inicialización correctas.')
