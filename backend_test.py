#!/usr/bin/env python3
"""
Life Sphere Tracker Backend API Testing
Tests all backend functionality including auth, spheres, indicators, reflections, and stats.
"""

import requests
import sys
import json
from datetime import datetime
from typing import Dict, List, Optional

class LifeSphereAPITester:
    def __init__(self, base_url="https://lifespheretracker.preview.emergentagent.com"):
        self.base_url = base_url
        self.api_url = f"{base_url}/api"
        self.token = None
        self.user_id = None
        self.tests_run = 0
        self.tests_passed = 0
        self.test_results = []
        
        # Test data storage
        self.created_spheres = []
        self.created_indicators = []
        self.created_reflections = []

    def log_test(self, name: str, success: bool, details: str = ""):
        """Log test result"""
        self.tests_run += 1
        if success:
            self.tests_passed += 1
            print(f"✅ {name}")
        else:
            print(f"❌ {name} - {details}")
        
        self.test_results.append({
            "name": name,
            "success": success,
            "details": details
        })

    def make_request(self, method: str, endpoint: str, data: dict = None, expected_status: int = 200) -> tuple:
        """Make API request with error handling"""
        url = f"{self.api_url}/{endpoint}"
        headers = {'Content-Type': 'application/json'}
        if self.token:
            headers['Authorization'] = f'Bearer {self.token}'

        try:
            if method == 'GET':
                response = requests.get(url, headers=headers)
            elif method == 'POST':
                response = requests.post(url, json=data, headers=headers)
            elif method == 'PUT':
                response = requests.put(url, json=data, headers=headers)
            elif method == 'DELETE':
                response = requests.delete(url, headers=headers)
            else:
                return False, {}, f"Unsupported method: {method}"

            success = response.status_code == expected_status
            try:
                response_data = response.json() if response.content else {}
            except:
                response_data = {}
            
            if not success:
                error_detail = f"Expected {expected_status}, got {response.status_code}"
                if response_data.get('detail'):
                    error_detail += f" - {response_data['detail']}"
                return False, response_data, error_detail
            
            return True, response_data, ""

        except Exception as e:
            return False, {}, f"Request failed: {str(e)}"

    def test_health_check(self):
        """Test API health"""
        success, data, error = self.make_request('GET', '')
        self.log_test("API Health Check", success and data.get('status') == 'ok', error)
        return success

    def test_user_registration(self):
        """Test user registration with default spheres creation"""
        test_username = f"testuser_{datetime.now().strftime('%H%M%S')}"
        test_password = "test123"
        
        success, data, error = self.make_request('POST', 'auth/register', {
            'username': test_username,
            'password': test_password
        })
        
        if success and data.get('token') and data.get('user'):
            self.token = data['token']
            self.user_id = data['user']['id']
            self.log_test("User Registration", True)
            return True
        else:
            self.log_test("User Registration", False, error)
            return False

    def test_user_login(self):
        """Test login with existing test user"""
        success, data, error = self.make_request('POST', 'auth/login', {
            'username': 'testuser',
            'password': 'test123'
        })
        
        if success and data.get('token'):
            self.token = data['token']
            self.user_id = data['user']['id']
            self.log_test("User Login", True)
            return True
        else:
            self.log_test("User Login", False, error)
            return False

    def test_auth_me(self):
        """Test getting current user info"""
        success, data, error = self.make_request('GET', 'auth/me')
        self.log_test("Get Current User", success and data.get('username'), error)
        return success

    def test_get_spheres(self):
        """Test getting user spheres"""
        success, data, error = self.make_request('GET', 'spheres')
        
        if success and isinstance(data, list):
            self.created_spheres = data
            # Check if default spheres were created (should be 3)
            has_default_spheres = len(data) >= 3
            self.log_test("Get Spheres", has_default_spheres, 
                         f"Found {len(data)} spheres" if has_default_spheres else "No default spheres found")
            return True
        else:
            self.log_test("Get Spheres", False, error)
            return False

    def test_get_indicators(self):
        """Test getting user indicators"""
        success, data, error = self.make_request('GET', 'indicators')
        
        if success and isinstance(data, list):
            self.created_indicators = data
            # Check if default indicators were created (should be 9: 3 per sphere)
            has_default_indicators = len(data) >= 9
            self.log_test("Get Indicators", has_default_indicators,
                         f"Found {len(data)} indicators" if has_default_indicators else "No default indicators found")
            return True
        else:
            self.log_test("Get Indicators", False, error)
            return False

    def test_create_sphere(self):
        """Test creating a new sphere"""
        success, data, error = self.make_request('POST', 'spheres', {
            'name': 'Test Sphere',
            'order': 10
        }, 200)
        
        if success and data.get('id'):
            self.created_spheres.append(data)
            self.log_test("Create Sphere", True)
            return data['id']
        else:
            self.log_test("Create Sphere", False, error)
            return None

    def test_update_sphere(self, sphere_id: str):
        """Test updating sphere"""
        success, data, error = self.make_request('PUT', f'spheres/{sphere_id}', {
            'name': 'Updated Test Sphere',
            'is_collapsed': True
        })
        
        updated_correctly = success and data.get('name') == 'Updated Test Sphere' and data.get('is_collapsed') == True
        self.log_test("Update Sphere", updated_correctly, error)
        return success

    def test_create_indicator(self, sphere_id: str):
        """Test creating a new indicator"""
        success, data, error = self.make_request('POST', 'indicators', {
            'name': 'Test Indicator',
            'sphere_id': sphere_id,
            'note': 'Test note',
            'unit': 'test units',
            'yearly_goal': 50,
            'quick_steps': [0.5, 1, 2],
            'order': 0
        }, 200)
        
        if success and data.get('id'):
            self.created_indicators.append(data)
            self.log_test("Create Indicator", True)
            return data['id']
        else:
            self.log_test("Create Indicator", False, error)
            return None

    def test_quick_add(self, indicator_id: str):
        """Test quick add functionality"""
        success, data, error = self.make_request('POST', f'indicators/{indicator_id}/quick-add', {
            'value': 1.5
        })
        
        if success and data.get('accumulated_value') == 1.5:
            self.log_test("Quick Add Value", True)
            return True
        else:
            self.log_test("Quick Add Value", False, error)
            return False

    def test_manual_value_update(self, indicator_id: str):
        """Test manual value update"""
        success, data, error = self.make_request('PUT', f'indicators/{indicator_id}', {
            'accumulated_value': 10.0
        })
        
        if success and data.get('accumulated_value') == 10.0:
            self.log_test("Manual Value Update", True)
            return True
        else:
            self.log_test("Manual Value Update", False, error)
            return False

    def test_indicator_status_calculation(self, indicator_id: str):
        """Test that indicator status is calculated correctly"""
        success, data, error = self.make_request('GET', f'indicators/{indicator_id}')
        
        if success and 'status' in data and 'progress_ratio' in data and 'progress_text' in data:
            # Check if status calculation makes sense
            status_valid = data['status'] in ['green', 'yellow', 'red', 'blue']
            self.log_test("Indicator Status Calculation", status_valid, 
                         f"Status: {data.get('status')}, Progress: {data.get('progress_text')}")
            return True
        else:
            self.log_test("Indicator Status Calculation", False, error)
            return False

    def test_create_reflection(self, indicator_id: str):
        """Test creating reflection"""
        success, data, error = self.make_request('POST', 'reflections', {
            'indicator_id': indicator_id,
            'text': 'Test reflection text',
            'decision_made': False
        }, 200)
        
        if success and data.get('id'):
            self.created_reflections.append(data)
            self.log_test("Create Reflection", True)
            return data['id']
        else:
            self.log_test("Create Reflection", False, error)
            return None

    def test_update_reflection(self, reflection_id: str):
        """Test updating reflection"""
        success, data, error = self.make_request('PUT', f'reflections/{reflection_id}', {
            'decision_made': True
        })
        
        if success and data.get('decision_made') == True:
            self.log_test("Update Reflection", True)
            return True
        else:
            self.log_test("Update Reflection", False, error)
            return False

    def test_get_reflections(self, indicator_id: str):
        """Test getting reflections for indicator"""
        success, data, error = self.make_request('GET', f'reflections?indicator_id={indicator_id}')
        
        if success and isinstance(data, list):
            self.log_test("Get Reflections", True, f"Found {len(data)} reflections")
            return True
        else:
            self.log_test("Get Reflections", False, error)
            return False

    def test_get_stats(self):
        """Test getting statistics"""
        success, data, error = self.make_request('GET', 'stats')
        
        if success and all(key in data for key in ['total', 'green', 'yellow', 'red', 'blue', 'days_passed']):
            self.log_test("Get Statistics", True, 
                         f"Total: {data['total']}, Green: {data['green']}, Yellow: {data['yellow']}, Red: {data['red']}, Blue: {data['blue']}")
            return True
        else:
            self.log_test("Get Statistics", False, error)
            return False

    def test_telegram_connect(self):
        """Test Telegram connection"""
        success, data, error = self.make_request('POST', 'telegram/connect', {
            'chat_id': '123456789'
        })
        
        self.log_test("Telegram Connect", success, error)
        return success

    def test_telegram_disconnect(self):
        """Test Telegram disconnection"""
        success, data, error = self.make_request('DELETE', 'telegram/disconnect')
        self.log_test("Telegram Disconnect", success, error)
        return success

    def cleanup_test_data(self):
        """Clean up created test data"""
        print("\n🧹 Cleaning up test data...")
        
        # Delete reflections
        for reflection in self.created_reflections:
            self.make_request('DELETE', f'reflections/{reflection["id"]}')
        
        # Delete indicators
        for indicator in self.created_indicators:
            if indicator.get('name') == 'Test Indicator':  # Only delete our test indicators
                self.make_request('DELETE', f'indicators/{indicator["id"]}')
        
        # Delete spheres
        for sphere in self.created_spheres:
            if sphere.get('name') in ['Test Sphere', 'Updated Test Sphere']:  # Only delete our test spheres
                self.make_request('DELETE', f'spheres/{sphere["id"]}')

    def run_all_tests(self):
        """Run comprehensive test suite"""
        print("🚀 Starting Life Sphere Tracker Backend API Tests\n")
        
        # Health check
        if not self.test_health_check():
            print("❌ API is not responding. Stopping tests.")
            return False

        # Authentication tests
        print("\n📝 Testing Authentication...")
        if not (self.test_user_registration() or self.test_user_login()):
            print("❌ Authentication failed. Stopping tests.")
            return False
        
        self.test_auth_me()

        # Data retrieval tests
        print("\n📊 Testing Data Retrieval...")
        self.test_get_spheres()
        self.test_get_indicators()
        self.test_get_stats()

        # CRUD operations tests
        print("\n🔧 Testing CRUD Operations...")
        
        # Create and test sphere
        sphere_id = self.test_create_sphere()
        if sphere_id:
            self.test_update_sphere(sphere_id)
            
            # Create and test indicator
            indicator_id = self.test_create_indicator(sphere_id)
            if indicator_id:
                self.test_quick_add(indicator_id)
                self.test_manual_value_update(indicator_id)
                self.test_indicator_status_calculation(indicator_id)
                
                # Test reflections
                reflection_id = self.test_create_reflection(indicator_id)
                if reflection_id:
                    self.test_update_reflection(reflection_id)
                    self.test_get_reflections(indicator_id)

        # Telegram tests
        print("\n📱 Testing Telegram Integration...")
        self.test_telegram_connect()
        self.test_telegram_disconnect()

        # Final stats check
        print("\n📈 Final Statistics Check...")
        self.test_get_stats()

        # Cleanup
        self.cleanup_test_data()

        # Results summary
        print(f"\n📊 Test Results: {self.tests_passed}/{self.tests_run} passed")
        
        if self.tests_passed == self.tests_run:
            print("🎉 All tests passed!")
            return True
        else:
            print("⚠️  Some tests failed. Check details above.")
            return False

def main():
    """Main test execution"""
    tester = LifeSphereAPITester()
    success = tester.run_all_tests()
    
    # Save detailed results
    with open('/app/backend_test_results.json', 'w') as f:
        json.dump({
            'timestamp': datetime.now().isoformat(),
            'total_tests': tester.tests_run,
            'passed_tests': tester.tests_passed,
            'success_rate': tester.tests_passed / tester.tests_run if tester.tests_run > 0 else 0,
            'test_details': tester.test_results
        }, f, indent=2)
    
    return 0 if success else 1

if __name__ == "__main__":
    sys.exit(main())