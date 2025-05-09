require 'json'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

Pod::Spec.new do |s|
  s.name         = package['name']
  s.version      = package['version']
  s.summary      = package['description']
  s.license      = package['license']
  s.authors      = package['author']
  s.homepage     = 'https://github.com/refinio/lama' # Can be updated to a local path or project URL if preferred
  s.platform     = :ios, '13.0'
  
  # Source points to the local directory where files are copied by the setup script.
  # The :path option tells Cocoapods this is a local pod.
  s.source       = { :path => '.' } 
  
  # Source files are within this module's ios directory
  s.source_files = 'ios/**/*.{h,m,mm,swift}'
  
  s.dependency 'React-Core'
  s.dependency 'React-RCTLinking' # May not be strictly needed by UDP, but often included
  s.dependency 'React-RCTNetwork' # May not be strictly needed by UDP, but often included
  # s.dependency 'SocketRocket' # SocketRocket is not used by Network.framework implementation
  
  # Needed for Network.framework
  s.frameworks = 'Network'
end 